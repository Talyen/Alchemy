import { readCombatFlag, writeCombatFlag as setFlag } from "./action-context";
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
import {
  absorbEnemyBlock,
  applySunderingArmorRemoval,
  enemyArmorAgainst,
  mitigateDamageToEnemy,
  reduceEnemyArmor,
} from "./enemy-mitigation-state";
import { halveRounded } from "./amount-helpers";
import { cardHasKeyword } from "./card-classification";
import { setEnemyStatus } from "./status-state";

function applyCrit(
  damage: number,
  state: BattleState,
  damageType: DamageType,
  guaranteed: boolean,
  rollCritical: boolean,
) {
  const chance =
    GLOBAL_CRIT_CHANCE_PERCENT + (state.deathsDoorActive ? state.gearEffects.criticalChanceWhileDeathsDoor : 0);
  const critical = guaranteed || (rollCritical && rollPercent(chance, getBattleRng(state), "critical"));
  if (!critical || damage <= 0) return { damage, critical: false };
  const bonusPercent = damageType === "physical" ? state.talentEffects.homesteadPhysicalCritDamagePercent : 0;
  const criticalMultiplier = CRIT_MULTIPLIER * (1 + bonusPercent / PERCENT_DENOMINATOR);
  return { damage: damage * criticalMultiplier, critical: true };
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
  if (damage === 0) return { state, remainingDamage: 0 };
  const { state: mitigated, remainingDamage } = mitigateDamageToEnemy(state, damageType, damage);
  return { state: mitigated, remainingDamage };
}

export function computeReflectedHolyDamageToEnemy(state: BattleState, blockLost: number) {
  if (blockLost <= 0 || state.talentEffects.holyReflectionBlockLostPercent <= 0) {
    return { state, remainingDamage: 0 };
  }
  const damage = Math.round(
    (blockLost * state.talentEffects.holyReflectionBlockLostPercent * getEnemyTraitDamageMultiplier(state, "holy")) /
      PERCENT_DENOMINATOR,
  );
  return absorbEnemyBlock(state, damage);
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

/** Kingbreaker adds enemy Armor after the critical multiplier, before final rounding and Block. */
export function kingbreakerArmorDamage(state: BattleState, damageType: DamageType, damageMultiplier = 1): number {
  return damageType === "stun" && state.gearEffects.armorIncreasesStun > 0
    ? state.enemyMitigation.armor * damageMultiplier
    : 0;
}

function resolveDamageAfterMitigation(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  card: BattleCard | undefined,
  finalDamage: number,
  blockBypass: number,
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
  } = absorbEnemyBlock(state, finalDamage, blockBypass, blockDamageMultiplier);
  const serpent = state.gearEffects.poisonedAttacksPierce > 0 && state.enemyStatuses.poison > 0 && card !== undefined;
  let nextState = applySunderingArmorRemoval(stateAfterBlock, effect.damageType);
  if (damageAfterBlock > 0 && card?.tags?.includes("archery"))
    nextState = reduceEnemyArmor(nextState, state.talentEffects.archeryArmorRemoval);
  // Ignored Armor remains in place for subsequent attacks.
  const ignoredArmor =
    state.gearEffects.armorPiercing + (card?.tags?.includes("archery") ? state.gearEffects.archeryArmorPiercing : 0);
  const effectiveArmor =
    serpent || kingbreakerArmorDamage(state, effect.damageType) > 0 || effect.ignoreArmor
      ? 0
      : enemyArmorAgainst(nextState, effect.damageType, ignoredArmor);
  const modifiedDamage = Math.max(0, damageAfterBlock - effectiveArmor);
  return { nextState, modifiedDamage, blockAbsorbed };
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
  eligibility = state,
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
    eligibility.playerHealth < eligibility.playerMaxHealth / HALF_DIVISOR &&
    !hasEnemyTrait(eligibility, "hollow-frame") &&
    hasGuaranteedAttackLeech(eligibility, effect)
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
  eligibility = state,
) {
  const power = computeCardAttackPower(state, effect, card, context, true, eligibility);
  const stateAfterFirst = power.state;
  const nextHitCrit = readCombatFlag(stateAfterFirst, "nextHitCrit");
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
    context?.guaranteedCrit === true || nextHitCrit || physicalCritReady || hawkEyeCritReady || gildedSealReady,
    criticalMode === "random",
  );
  const finalDamage = Math.round(
    criticalResult.damage +
      kingbreakerArmorDamage(state, effect.damageType, context?.damageMultiplier) +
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
  const hit = resolveDamageAfterMitigation(
    prepared,
    effect,
    card,
    finalDamage,
    effect.ignoreBlock || flashwick ? state.enemyMitigation.block : tolltakerBypass,
  );
  let nextState = hit.nextState;
  if (hit.modifiedDamage > 0) {
    if (gildedSealReady) {
      nextState = setFlag(nextState, "gildedSealReady", false);
    } else {
      if (nextHitCrit) nextState = setFlag(nextState, "nextHitCrit", false);
      if (hawkEyeCritReady) nextState = setFlag(nextState, "hawkEyeReady", false);
    }
    if (physicalCritReady) nextState = setFlag(nextState, "nextPhysicalCrit", false);
  }
  const bonusFreezeBuildup =
    card &&
    context?.origin !== "companion" &&
    effect.damageType === "freeze" &&
    state.gearEffects.blockedFreezeBuildupAgainstBurning > 0 &&
    state.enemyStatuses.burn > 0
      ? halveRounded(hit.blockAbsorbed)
      : 0;
  return {
    ...hit,
    nextState,
    critical: criticalResult.critical,
    bonusFreezeBuildup,
  };
}
