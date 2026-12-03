import { LABYRINTH_MODIFIER_CONFIG, MIN_MAX_MANA_FLOOR, UNIQUE_GEAR_COMBAT } from "@/lib/game-constants";
import { readCombatFlag } from "./action-context";
import { cardHasDamageType, cardHasKeyword, isNatureCard } from "./card-classification";
import { hasEncounterBenefit } from "./encounter-trait-state";
import type { BattleCard } from "@/lib/game-data";
import type { BattleSnapshot, CombatFlags } from "./types";

type BooleanCombatFlag = {
  [K in keyof CombatFlags]: CombatFlags[K] extends boolean ? K : never;
}[keyof CombatFlags];

type CardCostState = { action?: import("./action-context").BattleActionContext } & Pick<
  BattleSnapshot,
  "flags" | "talentEffects" | "gearEffects" | "uniqueGear" | "encounterBenefits"
>;

function computeStandardCost(state: CardCostState, card: BattleCard, discountedCost: number) {
  const result = {
    effectiveCost: 0,
    consumedFlags: new Set<BooleanCombatFlag>(),
    disarmedFlags: new Set<BooleanCombatFlag>(),
    spentArmedDiscount: false,
  };
  if (card.cost === 0) return result;

  if (
    state.talentEffects.firstBurnCardFree &&
    !readCombatFlag(state, "firstBurnCardFreeUsed") &&
    cardHasKeyword(card, "burn")
  ) {
    result.consumedFlags.add("firstBurnCardFreeUsed");
    return result;
  }
  if (discountedCost === 0) return result;

  // Holy, then Archery, then Nature: spend only the first matching opportunity.
  let freeFlag: BooleanCombatFlag | undefined;
  if (readCombatFlag(state, "nextHolyCardFree") && (cardHasKeyword(card, "holy") || cardHasDamageType(card, "holy"))) {
    freeFlag = "nextHolyCardFree";
  } else if (readCombatFlag(state, "nextArcheryCardFree") && cardHasKeyword(card, "archery")) {
    freeFlag = "nextArcheryCardFree";
  } else if (readCombatFlag(state, "nextNatureCardFree") && isNatureCard(card)) {
    freeFlag = "nextNatureCardFree";
  }
  if (freeFlag) {
    result.disarmedFlags.add(freeFlag);
    return result;
  }

  const armedReduction = readCombatFlag(state, "nextCardCostReduction");
  result.spentArmedDiscount = armedReduction > 0;
  result.effectiveCost = result.spentArmedDiscount ? Math.max(0, discountedCost - armedReduction) : discountedCost;
  return result;
}

function getEncounterCostDiscount(
  state: CardCostState,
  card: BattleCard,
): { discount: number; quickdrawUsed: boolean } {
  const fleeting = card.consume && hasEncounterBenefit(state, "fleeting");
  const quickdraw =
    card.cost > 0 &&
    hasEncounterBenefit(state, "quickdraw") &&
    !readCombatFlag(state, "encounterArcheryUsed") &&
    cardHasKeyword(card, "archery");
  const discount =
    (fleeting ? LABYRINTH_MODIFIER_CONFIG.costReduction : 0) +
    (quickdraw ? LABYRINTH_MODIFIER_CONFIG.costReduction : 0);
  return { discount, quickdrawUsed: quickdraw };
}

type UniqueCostDiscounts = Partial<Pick<BattleSnapshot["uniqueGear"], "knightsAnswerReady" | "returningFlightUids">>;

export function hasWildheartOpportunity(state: Pick<CardCostState, "gearEffects" | "uniqueGear">, card: BattleCard) {
  return state.gearEffects.dodgeReadiesNatureCrit > 0 && state.uniqueGear.wildheartReady && isNatureCard(card);
}

function resolveGearCostTriggers(
  state: CardCostState,
  card: BattleCard,
): { isFree: boolean; returnedDiscount: number; uniqueDiscounts: UniqueCostDiscounts } {
  const { gearEffects: gear, uniqueGear: unique } = state;
  const natureFree = hasWildheartOpportunity(state, card);
  const physicalFree =
    gear.blockReadiesFreePhysical > 0 && unique.knightsAnswerReady && cardHasDamageType(card, "physical");
  const isReturning = card.uid !== undefined && unique.returningFlightUids.includes(card.uid);
  const returned = gear.recoverLastArcheryCard > 0 && isReturning;

  const uniqueDiscounts: UniqueCostDiscounts = {};
  // Wildheart's critical opportunity is spent with this Nature card anyway.
  // Its free play leaves the independent Physical allowance for a later card.
  if (card.cost > 0 && physicalFree && !natureFree) uniqueDiscounts.knightsAnswerReady = false;
  if (isReturning) uniqueDiscounts.returningFlightUids = unique.returningFlightUids.filter((uid) => uid !== card.uid);

  return {
    isFree: natureFree || physicalFree,
    returnedDiscount: returned ? UNIQUE_GEAR_COMBAT.returnedCardDiscount : 0,
    uniqueDiscounts,
  };
}

export function computeEffectiveCost(state: CardCostState, card: BattleCard) {
  const { discount, quickdrawUsed } = getEncounterCostDiscount(state, card);
  const { isFree, returnedDiscount, uniqueDiscounts } = resolveGearCostTriggers(state, card);
  const discountedCost = isFree ? 0 : Math.max(0, card.cost - discount - returnedDiscount);
  const result = computeStandardCost(state, card, discountedCost);
  // Flashpoint takes priority and leaves the Unique free-card opportunity armed.
  if (result.consumedFlags.has("firstBurnCardFreeUsed")) delete uniqueDiscounts.knightsAnswerReady;
  if (quickdrawUsed) result.consumedFlags.add("encounterArcheryUsed");
  return { ...result, uniqueDiscounts };
}

export function computeAdditionalCardPayment(state: BattleSnapshot, card: BattleCard) {
  const cost = card.effects.find((effect) => effect.kind === "spend-card-resource");
  if (!cost) return null;
  const { resource } = cost;
  const amount =
    resource === "thorns" ? Math.min(state.playerStatuses.thorns, cost.amount ?? Infinity) : (cost.amount ?? 0);
  const available =
    resource === "gold"
      ? state.gold
      : resource === "crystal"
        ? state.maxMana - MIN_MAX_MANA_FLOOR
        : state.playerStatuses[resource];
  return { resource, amount, affordable: amount > 0 && available >= amount };
}

export function computeCardPayment(state: BattleSnapshot, card: BattleCard) {
  const cost = computeEffectiveCost(state, card);
  const manaCost = Math.min(state.mana, cost.effectiveCost);
  const missingMana = cost.effectiveCost - manaCost;
  const usesBlock = missingMana > 0 && state.gearEffects.blockPaysFreezeMana > 0 && cardHasKeyword(card, "freeze");
  const blockCost = usesBlock ? missingMana * UNIQUE_GEAR_COMBAT.winterBlockPerMana : 0;
  const additional = computeAdditionalCardPayment(state, card);
  return {
    ...cost,
    manaCost,
    blockCost,
    additional,
    affordable:
      (additional?.affordable ?? true) && (missingMana === 0 || (usesBlock && state.playerStatuses.block >= blockCost)),
  };
}
