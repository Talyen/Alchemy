import { readCombatFlag } from "./action-context";
import type { BattleCard, BattleCardEffect, DamageType } from "@/lib/game-data";
import { getBattleRng, rollPercent } from "@/lib/rng";
import {
  CRIT_MULTIPLIER,
  GLOBAL_CRIT_CHANCE_PERCENT,
  HALF_DIVISOR,
  LABYRINTH_MODIFIER_CONFIG,
  PERCENT_DENOMINATOR,
} from "../game-constants";
import type { CardEffectResolutionContext } from "./effect-handlers/handler-types";
import { paceCombatDamage } from "./fight-pacing";
import { gearFrozenDamageMultiplier } from "./scaled-damage";
import { computeBaseDamage, shatterbellBuildupSpent } from "./player-damage-base";
import { applyFirstDamageBonus, resolveDamageBonusMultiplier } from "./player-damage-multipliers";
import {
  getEnemyDamageMultiplier,
  getEnemyDamageVulnerabilityBonus,
  getEnemyTraitDamageMultiplier,
} from "./status-helpers";
import type { BattleState } from "./types";
import { hasEncounterBenefit, hasEnemyTrait } from "./encounter-trait-state";
import { applySunderingArmorRemoval, reduceEnemyArmor } from "./enemy-mitigation-state";
import { writeCombatFlag as setFlag } from "./action-context";
import { halveRounded } from "./amount-helpers";
import { cardHasKeyword } from "./card-classification";
import { setEnemyStatus } from "./status-state";

function applyCrit(
  damage: number,
  state: BattleState,
  damageType: DamageType,
  guaranteed = false,
  rollCritical = true,
) {
  const chance =
    GLOBAL_CRIT_CHANCE_PERCENT + (state.deathsDoorActive ? state.gearEffects.criticalChanceWhileDeathsDoor : 0);
  const critical =
    guaranteed ||
    readCombatFlag(state, "nextHitCrit") ||
    (rollCritical && rollPercent(chance, getBattleRng(state), "critical"));
  const bonusPercent = damageType === "physical" ? state.talentEffects.homesteadPhysicalCritDamagePercent : 0;
  const criticalMultiplier = CRIT_MULTIPLIER * (1 + bonusPercent / PERCENT_DENOMINATOR);
  return {
    damage: critical && damage > 0 ? damage * criticalMultiplier : damage,
    critical: critical && damage > 0,
  };
}

function applyBlockAbsorption(state: BattleState, damage: number, blockBypass = 0, blockDamageMultiplier = 1) {
  const effectiveBlock = Math.max(0, state.enemyMitigation.block - blockBypass);
  const blockSpent = Math.min(damage * blockDamageMultiplier, effectiveBlock);
  const blockAbsorbed = Math.round(blockSpent / blockDamageMultiplier);
  const remainingDamage = Math.max(0, damage - blockAbsorbed);
  let nextState = state;
  if (blockSpent > 0) {
    nextState = {
      ...nextState,
      enemyMitigation: {
        ...nextState.enemyMitigation,
        block: nextState.enemyMitigation.block - blockSpent,
      },
    };
  }
  return { state: nextState, remainingDamage, blockAbsorbed };
}

export function computeTalentDamageToEnemy(
  state: BattleState,
  damageType: DamageType,
  amount: number,
  source: "talent-fixed" | "talent-derived",
) {
  const base =
    source === "talent-derived"
      ? Math.round(amount)
      : paceCombatDamage(state, amount + getEnemyDamageVulnerabilityBonus(state), "player");
  const multiplier =
    source === "talent-derived"
      ? getEnemyTraitDamageMultiplier(state, damageType)
      : getEnemyDamageMultiplier(state, damageType) * gearFrozenDamageMultiplier(state);
  const damage = Math.max(0, Math.round(base * multiplier));
  const afterBlock = applyBlockAbsorption(state, damage);
  const sundered = damage > 0 ? applySunderingArmorRemoval(afterBlock.state, damageType) : afterBlock.state;
  const armor = damageType === "physical" || damageType === "stun" ? sundered.enemyMitigation.armor : 0;
  return { state: sundered, remainingDamage: Math.max(0, afterBlock.remainingDamage - armor) };
}

export function computeReflectedHolyDamageToEnemy(state: BattleState, blockLost: number) {
  if (blockLost <= 0 || state.talentEffects.holyReflectionBlockLostPercent <= 0) {
    return { state, remainingDamage: 0 };
  }
  const damage = Math.round(
    (blockLost * state.talentEffects.holyReflectionBlockLostPercent * getEnemyTraitDamageMultiplier(state, "holy")) /
      PERCENT_DENOMINATOR,
  );
  return applyBlockAbsorption(state, damage);
}

const ENCOUNTER_FIRST_HIT_BY_DAMAGE_TYPE: Partial<
  Record<
    DamageType,
    {
      id: "heavy-hand" | "consecrated" | "wildheart";
      flag: "encounterPhysicalUsed" | "encounterHolyUsed" | "encounterNatureUsed";
    }
  >
> = {
  physical: { id: "heavy-hand", flag: "encounterPhysicalUsed" },
  holy: { id: "consecrated", flag: "encounterHolyUsed" },
  nature: { id: "wildheart", flag: "encounterNatureUsed" },
};

function resolveEncounterFirstHit(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  playedCard: boolean,
): { state: BattleState; multiplier: number } {
  const firstAttack = ENCOUNTER_FIRST_HIT_BY_DAMAGE_TYPE[effect.damageType];
  if (
    playedCard &&
    firstAttack &&
    hasEncounterBenefit(state, firstAttack.id) &&
    !readCombatFlag(state, firstAttack.flag)
  ) {
    return { state: setFlag(state, firstAttack.flag, true), multiplier: LABYRINTH_MODIFIER_CONFIG.double };
  }
  return { state, multiplier: 1 };
}

function resolveDamageAfterMitigation(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  card: BattleCard | undefined,
  finalDamage: number,
  critical: boolean,
  options: { physicalCritReady: boolean; gildedSealReady: boolean; kingbreaker: boolean; blockBypass: number },
) {
  const blockDamageMultiplier =
    state.gearEffects.companionArcheryBlockDamageMultiplier > 0 &&
    state.activeCompanion &&
    card &&
    cardHasKeyword(card, "archery")
      ? state.gearEffects.companionArcheryBlockDamageMultiplier
      : 1;
  const {
    state: stateAfterBlock,
    remainingDamage: damageAfterBlock,
    blockAbsorbed,
  } = applyBlockAbsorption(state, finalDamage, options.blockBypass, blockDamageMultiplier);
  const critReady = readCombatFlag(stateAfterBlock, "nextHitCrit");
  const isPhysicalOrStun = effect.damageType === "physical" || effect.damageType === "stun";
  const serpent = state.gearEffects.poisonedAttacksPierce > 0 && state.enemyStatuses.poison > 0 && card !== undefined;
  let nextState = applySunderingArmorRemoval(stateAfterBlock, effect.damageType);
  if (damageAfterBlock > 0 && card?.tags?.includes("archery"))
    nextState = reduceEnemyArmor(nextState, state.talentEffects.archeryArmorRemoval);
  // Ignored Armor remains in place for subsequent attacks.
  const ignoredArmor =
    state.gearEffects.armorPiercing + (card?.tags?.includes("archery") ? state.gearEffects.archeryArmorPiercing : 0);
  const effectiveArmor =
    isPhysicalOrStun && !serpent && !options.kingbreaker && !effect.ignoreArmor
      ? Math.max(0, nextState.enemyMitigation.armor - ignoredArmor)
      : 0;
  const modifiedDamage = Math.max(0, damageAfterBlock - effectiveArmor);
  if (options.gildedSealReady && modifiedDamage > 0) nextState = setFlag(nextState, "gildedSealReady", false);
  if (critReady && !options.gildedSealReady && modifiedDamage > 0) nextState = setFlag(nextState, "nextHitCrit", false);
  if (options.physicalCritReady && modifiedDamage > 0) nextState = setFlag(nextState, "nextPhysicalCrit", false);
  return {
    nextState,
    modifiedDamage,
    critical,
    blockAbsorbed,
  };
}

function hasGuaranteedAttackLeech(state: BattleState, effect: Extract<BattleCardEffect, { kind: "damage" }>) {
  if (effect.lifesteal) return true;
  if (effect.damageType === "physical") return state.gearEffects.physicalLeechBelowHalfHealth > 0;
  if (effect.damageType === "holy")
    return state.talentEffects.holyLifestealPercent > 0 && !state.flags.blessedLeechUsedThisTurn;
  return (
    (effect.damageType === "burn" || effect.damageType === "bleed") &&
    state.gearEffects.burnBleedMirrorAndLeech > 0 &&
    state.enemyStatuses.burn > 0 &&
    state.enemyStatuses.bleed > 0
  );
}

export function computeCardAttackPower(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  card?: BattleCard,
  context?: Pick<
    CardEffectResolutionContext,
    "origin" | "baseDamageBonus" | "damageMultiplier" | "lastArcheryDamagePercent"
  >,
  includeEnemyTraits = true,
) {
  const encounter = resolveEncounterFirstHit(state, effect, context?.origin === "played-card");
  state = encounter.state;
  const companionAttack = context?.origin === "companion";
  const baseDamage = computeBaseDamage(state, effect, {
    card,
    bonus: context?.baseDamageBonus,
    companionAttack,
  });
  const { state: stateAfterFirst, firstBonus } = applyFirstDamageBonus(state, effect);
  const totalMultiplier = resolveDamageBonusMultiplier(stateAfterFirst, effect, {
    card,
    firstBonus,
    companionAttack,
    includeEnemyTraits,
  });
  const lastWord = 1 + (context?.lastArcheryDamagePercent ?? 0) / PERCENT_DENOMINATOR;
  const bloodHunger =
    card &&
    !companionAttack &&
    state.gearEffects.leechDamageBelowHalfHealthPercent > 0 &&
    state.playerHealth < state.playerMaxHealth / HALF_DIVISOR &&
    !hasEnemyTrait(state, "hollow-frame") &&
    hasGuaranteedAttackLeech(state, effect)
      ? 1 + state.gearEffects.leechDamageBelowHalfHealthPercent / PERCENT_DENOMINATOR
      : 1;
  const scaledDamage = Math.round(baseDamage * totalMultiplier * encounter.multiplier * lastWord * bloodHunger);
  const pacedDamage = paceCombatDamage(stateAfterFirst, scaledDamage, "player");
  const repeatedDamage = Math.round(pacedDamage * (context?.damageMultiplier ?? 1));
  return { state: stateAfterFirst, damage: repeatedDamage };
}

export function computeCardDamageToEnemy(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  card?: BattleCard,
  context?: CardEffectResolutionContext,
  criticalMode: "random" | "prepared-only" = "random",
) {
  const power = computeCardAttackPower(state, effect, card, context);
  const stateAfterFirst = power.state;
  const physicalCritReady = effect.damageType === "physical" && readCombatFlag(stateAfterFirst, "nextPhysicalCrit");
  const hawkEyeCritReady =
    card !== undefined &&
    !state.action &&
    context?.origin !== "companion" &&
    state.talentEffects.archeryCritOnCrowdControl &&
    state.flags.hawkEyeReady;
  const gildedSealReady =
    card !== undefined &&
    context?.origin !== "companion" &&
    effect.damageType === "holy" &&
    state.gearEffects.goldPreparesHolyCrit > 0 &&
    readCombatFlag(stateAfterFirst, "gildedSealReady");
  const criticalResult = applyCrit(
    power.damage,
    stateAfterFirst,
    effect.damageType,
    context?.guaranteedCrit === true || physicalCritReady || hawkEyeCritReady || gildedSealReady,
    criticalMode === "random",
  );
  const kingbreaker = effect.damageType === "stun" && state.gearEffects.armorIncreasesStun > 0;
  const finalDamage = Math.round(
    criticalResult.damage +
      (kingbreaker ? state.enemyMitigation.armor * (context?.damageMultiplier ?? 1) : 0) +
      (context?.enemyHitFlatBonus ?? 0),
  );

  const flashwick =
    card?.consume &&
    context?.origin !== "companion" &&
    effect.damageType === "burn" &&
    state.gearEffects.consumeBurnIgnoresBlock > 0;
  const tolltakerBypass =
    finalDamage > 0 && card && context?.origin !== "companion"
      ? readCombatFlag(stateAfterFirst, "nextAttackBlockBypass")
      : 0;
  let prepared = tolltakerBypass > 0 ? setFlag(stateAfterFirst, "nextAttackBlockBypass", 0) : stateAfterFirst;
  const freezeSpent =
    finalDamage > 0 && card && context?.origin !== "companion"
      ? shatterbellBuildupSpent(prepared, effect.damageType)
      : 0;
  if (freezeSpent > 0) prepared = setEnemyStatus(prepared, "freeze", prepared.enemyStatuses.freeze - freezeSpent);
  const { blockAbsorbed, ...hit } = resolveDamageAfterMitigation(
    prepared,
    effect,
    card,
    finalDamage,
    criticalResult.critical,
    {
      physicalCritReady,
      gildedSealReady,
      kingbreaker,
      blockBypass: effect.ignoreBlock || flashwick ? state.enemyMitigation.block : tolltakerBypass,
    },
  );
  const bonusFreezeBuildup =
    card &&
    context?.origin !== "companion" &&
    effect.damageType === "freeze" &&
    state.gearEffects.blockedFreezeBuildupAgainstBurning > 0 &&
    state.enemyStatuses.burn > 0
      ? halveRounded(blockAbsorbed)
      : 0;
  return {
    ...hit,
    blockAbsorbed,
    nextState:
      hawkEyeCritReady && !gildedSealReady && hit.modifiedDamage > 0
        ? setFlag(hit.nextState, "hawkEyeReady", false)
        : hit.nextState,
    bonusFreezeBuildup,
  };
}
