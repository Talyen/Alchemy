import { readCombatFlag } from "./action-context";
import {
  isPotionCard,
  type BattleCard,
  type BattleCardEffect,
  type DamageType,
  type TalentEffectManifest,
} from "@/lib/game-data";
import { LOW_HEALTH_THRESHOLD_PERCENT, PERCENT_DENOMINATOR } from "../game-constants";
import { halveRounded, scalePercent } from "./amount-helpers";
import { flatDamageBonus } from "./damage-modifiers";
import {
  getEnemyDamageVulnerabilityBonus,
  getPoisonBonusAgainstBleeding,
  getPoisonDamageMultiplierAgainstBleeding,
} from "./status-helpers";
import type { BattleSnapshot, BattleState } from "./types";

function forgeDamagePercent(
  damageType: DamageType,
  talents: TalentEffectManifest,
  gear: BattleSnapshot["gearEffects"],
): number {
  const burn = Math.max(talents.forgeBurnDamagePercent, talents.homesteadForgeBurnPercent ?? 0);
  const bleed = talents.forgeBleedDamagePercent;
  const shared = gear.sharedBurnBleedBonuses > 0;
  switch (damageType) {
    case "physical":
    case "stun":
      return PERCENT_DENOMINATOR;
    case "holy":
      return gear.oathkeeperHolyAndBlock > 0 || gear.goldGrantsForgeAndHoly > 0
        ? Math.max(50, talents.forgeHolyDamagePercent)
        : talents.forgeHolyDamagePercent;
    case "burn":
      return shared ? Math.max(burn, bleed) : burn;
    case "bleed":
      return shared ? Math.max(burn, bleed) : bleed;
    case "poison":
    case "freeze":
    case "nature":
      return 0;
  }
}

function blockScaledDamage(state: BattleState, percent: number): number {
  return scalePercent(state.playerStatuses.block, percent, PERCENT_DENOMINATOR);
}

export function getForgeBonusForDamage(state: BattleSnapshot, damageType: DamageType): number {
  const percent = forgeDamagePercent(damageType, state.talentEffects, state.gearEffects);
  if (!(percent > 0)) return 0;
  const forge = state.playerStatuses.forge;
  if (damageType === "physical" && state.talentEffects.forgeToPhysicalDamageMultiplier > 0) {
    // Round the converted Forge bonus like every other magnitude so damage
    // multipliers apply to an integer, matching Shield Slam's Block scaling.
    return Math.round(forge * state.talentEffects.forgeToPhysicalDamageMultiplier);
  }
  return scalePercent(forge, percent);
}

/** An explicit Forge percentage replaces the normal damage-type conversion. */
export function getAttackAmountWithForge(state: BattleSnapshot, effect: Extract<BattleCardEffect, { kind: "damage" }>) {
  if (effect.forgeBonusPercent !== undefined)
    return effect.amount + scalePercent(state.playerStatuses.forge, effect.forgeBonusPercent);

  const forge = getForgeBonusForDamage(state, effect.damageType);
  if (effect.equalToBlock)
    return scalePercent(state.playerStatuses.block, effect.equalToBlockPercent ?? PERCENT_DENOMINATOR) + forge;
  const thorns = scalePercent(state.playerStatuses.thorns, effect.thornsBonusPercent ?? 0);
  return (effect.equalToArmor ? state.playerStatuses.armor : effect.amount) + thorns + forge;
}

function computeBaseRawAmount(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  card?: BattleCard,
): number {
  let amount = getAttackAmountWithForge(state, effect);
  if (state.action?.source === "repeat" && (effect.equalToBlock || effect.equalToArmor)) amount += effect.amount;
  if (card?.tags?.includes("archery")) {
    if (amount > 0) {
      if (!state.flags.piercingShotUsedThisTurn) amount += state.talentEffects.archeryDamageBonus;
      if (state.activeCompanion) amount += state.trinketEffects.archeryDamageWithCompanion;
    }
    amount += state.talentEffects.flatArrowDamage + state.gearEffects.flatArrowDamage;
    if (readCombatFlag(state, "archerySecondCardActive")) {
      amount += state.talentEffects.archerySecondCardDamage;
    }
  }
  return amount;
}

function applyDamageTypeModifiers(state: BattleState, damageType: DamageType, rawAmount: number): number {
  let amount = rawAmount + flatDamageBonus(state, damageType);
  switch (damageType) {
    case "physical":
      amount += scalePercent(state.playerStatuses.armor, state.talentEffects.armorPhysicalDamagePercent);
      if (state.talentEffects.blockToPhysicalDamageMultiplier > 0)
        amount += Math.round(state.playerStatuses.block * state.talentEffects.blockToPhysicalDamageMultiplier);
      return amount;
    case "holy":
      amount += scalePercent(state.gold, state.talentEffects.holyGoldPercent, PERCENT_DENOMINATOR);
      amount += scalePercent(
        state.playerStatuses.block,
        state.gearEffects.holyDamageFromBlockPercent,
        PERCENT_DENOMINATOR,
      );
      amount += scalePercent(state.gold, state.gearEffects.holyDamageFromGoldPercent, PERCENT_DENOMINATOR);
      return amount + blockScaledDamage(state, state.talentEffects.blockHolyDamagePercent);
    case "bleed":
      return amount;
    case "stun":
      return amount + blockScaledDamage(state, state.talentEffects.blockStunDamagePercent);
    case "burn":
      if (state.talentEffects.burnDamagePerMana > 0)
        amount += scalePercent(state.mana, state.talentEffects.burnDamagePerMana);
      return amount;
    case "freeze":
      if (state.talentEffects.freezeDamagePerMana > 0)
        amount += scalePercent(state.mana, state.talentEffects.freezeDamagePerMana);
      return amount;
    case "nature":
      return amount;
    case "poison":
      return Math.round(
        (amount + getPoisonBonusAgainstBleeding(state)) * getPoisonDamageMultiplierAgainstBleeding(state),
      );
  }
}

function conditionalAttackBonus(
  state: BattleState,
  damageType: DamageType,
  card: BattleCard | undefined,
  companionAttack: boolean,
): number {
  if (companionAttack || !card) return 0;
  const gear = state.gearEffects;
  let bonus = state.enemyHealth === state.enemyMaxHealth ? gear.attackBonusVsFullHealth : 0;
  if (state.enemyHealth * PERCENT_DENOMINATOR < state.enemyMaxHealth * LOW_HEALTH_THRESHOLD_PERCENT)
    bonus += gear.attackBonusVsLowHealth;
  if (state.enemyCC.stunSkipTurns > 0) bonus += gear.attackBonusVsStunned;
  if (state.enemyStatuses.poison > 0 && card.tags?.includes("archery")) bonus += gear.archeryAttackBonusVsPoisoned;
  const sharesBleed = damageType === "bleed" || (damageType === "burn" && gear.sharedBurnBleedBonuses > 0);
  if (sharesBleed && state.enemyStatuses.bleed === 0) bonus += gear.bleedAttackBonusVsUnbled;
  if (damageType === "holy" && state.enemyStatuses.burn > 0) bonus += gear.holyAttackBonusVsBurning;
  if (damageType === "freeze") {
    if (state.enemyStatuses.burn > 0) bonus += gear.freezeAttackBonusVsBurning;
    if (state.playerStatuses.block > 0) bonus += gear.freezeAttackBonusWithBlock;
  }
  return bonus;
}

export function shatterbellBuildupSpent(state: BattleState, damageType: DamageType): number {
  return damageType === "stun" && state.gearEffects.stunSpendsFreezeBuildup > 0
    ? halveRounded(state.enemyStatuses.freeze)
    : 0;
}

function uniqueAttackBonus(state: BattleState, damageType: DamageType): number {
  switch (damageType) {
    case "physical":
      return scalePercent(state.enemyStatuses.bleed, state.gearEffects.physicalDamageFromEnemyBleedPercent);
    case "poison":
      return scalePercent(state.playerStatuses.thorns, state.gearEffects.poisonDamageFromThornsPercent);
    case "stun":
      return shatterbellBuildupSpent(state, damageType);
    case "bleed":
    case "burn":
    case "freeze":
    case "holy":
    case "nature":
      return 0;
  }
}

export function computeBaseDamage(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  {
    card,
    bonus = 0,
    companionAttack = false,
  }: {
    card?: BattleCard | undefined;
    bonus?: number | undefined;
    companionAttack?: boolean;
  } = {},
): number {
  // These bonuses enlarge the original packet; they do not create follow-up hits.
  const potion = card && !companionAttack && isPotionCard(card);
  const poisonPotionBonus = potion && effect.damageType === "poison" ? state.talentEffects.poisonDamageOnConsume : 0;
  const consumeBurnBonus =
    card?.consume && !companionAttack && effect.damageType === "burn" ? state.gearEffects.burnOnConsume : 0;
  const potionBonus = potion ? (state.talentEffects.homesteadPotionBonus ?? 0) : 0;
  const signatureBonus = card && !companionAttack ? uniqueAttackBonus(state, effect.damageType) : 0;
  const rawAmount =
    computeBaseRawAmount(state, effect, card) +
    signatureBonus +
    bonus +
    poisonPotionBonus +
    consumeBurnBonus +
    potionBonus +
    conditionalAttackBonus(state, effect.damageType, card, companionAttack);
  const hasBlock = effect.equalToBlock === true;
  const hasArmor = effect.equalToArmor === true;
  const isEqualTo = hasBlock || hasArmor;
  const vulnerabilityBonus = getEnemyDamageVulnerabilityBonus(state);
  if (isEqualTo) return Math.max(0, rawAmount + (rawAmount > 0 ? vulnerabilityBonus : 0));
  const sharedBonus =
    state.gearEffects.sharedBurnBleedBonuses <= 0
      ? 0
      : effect.damageType === "burn"
        ? applyDamageTypeModifiers(state, "bleed", 0)
        : effect.damageType === "bleed"
          ? applyDamageTypeModifiers(state, "burn", 0)
          : 0;
  const amount = applyDamageTypeModifiers(state, effect.damageType, rawAmount) + sharedBonus;
  // Keep vulnerability bonuses inside the existing type-scaling stage, but
  // require a positive packet before they can enlarge it.
  return Math.max(
    0,
    amount > 0 && vulnerabilityBonus > 0
      ? applyDamageTypeModifiers(state, effect.damageType, rawAmount + vulnerabilityBonus) + sharedBonus
      : amount,
  );
}
