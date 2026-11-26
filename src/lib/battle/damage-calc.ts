import { readCombatFlag } from "./action-context";
import type { BattleCard, BattleCardEffect, DamageType } from "@/lib/game-data";
import { getBattleRng, rollPercent } from "@/lib/rng";
import {
  CRIT_MULTIPLIER,
  GLOBAL_CRIT_CHANCE_PERCENT,
  LABYRINTH_MODIFIER_CONFIG,
  PERCENT_DENOMINATOR,
} from "../game-constants";
import type { CardEffectResolutionContext } from "./effect-handlers/handler-types";
import { paceCombatDamage } from "./fight-pacing";
import { gearFrozenDamageMultiplier } from "./scaled-damage";
import { computeBaseDamage } from "./player-damage-base";
import { applyFirstDamageBonus, resolveDamageBonusMultiplier } from "./player-damage-multipliers";
import {
  getEnemyDamageMultiplier,
  getEnemyDamageVulnerabilityBonus,
  getEnemyTraitDamageMultiplier,
} from "./status-helpers";
import type { BattleState } from "./types";
import { hasEncounterBenefit } from "./encounter-trait-state";
import { applySunderingArmorRemoval, reduceEnemyArmor } from "./enemy-mitigation-state";
import { writeCombatFlag as setFlag } from "./action-context";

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

function applyBlockAbsorption(
  state: BattleState,
  damage: number,
  blockBypass = 0,
): { state: BattleState; remainingDamage: number } {
  const effectiveBlock = Math.max(0, state.enemyMitigation.block - blockBypass);
  const blockAbsorbed = Math.min(damage, effectiveBlock);
  const remainingDamage = Math.max(0, damage - blockAbsorbed);
  let nextState = state;
  if (blockAbsorbed > 0) {
    nextState = {
      ...nextState,
      enemyMitigation: {
        ...nextState.enemyMitigation,
        block: nextState.enemyMitigation.block - blockAbsorbed,
      },
    };
  }
  return { state: nextState, remainingDamage };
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
  physicalCritReady: boolean,
  kingbreaker: boolean,
  tolltakerBypass: number,
): { nextState: BattleState; modifiedDamage: number; critical: boolean } {
  const { state: stateAfterBlock, remainingDamage: damageAfterBlock } = applyBlockAbsorption(
    state,
    finalDamage,
    effect.ignoreBlock ? state.enemyMitigation.block : tolltakerBypass,
  );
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
    isPhysicalOrStun && !serpent && !kingbreaker && !effect.ignoreArmor
      ? Math.max(0, nextState.enemyMitigation.armor - ignoredArmor)
      : 0;
  const modifiedDamage = Math.max(0, damageAfterBlock - effectiveArmor);
  if (critReady && modifiedDamage > 0) nextState = setFlag(nextState, "nextHitCrit", false);
  if (physicalCritReady && modifiedDamage > 0) nextState = setFlag(nextState, "nextPhysicalCrit", false);
  return {
    nextState,
    modifiedDamage,
    critical,
  };
}

export function computeCardAttackPower(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  card?: BattleCard,
  context?: Pick<CardEffectResolutionContext, "origin" | "baseDamageBonus" | "damageMultiplier">,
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
  const scaledDamage = Math.round(baseDamage * totalMultiplier * encounter.multiplier);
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
  const criticalResult = applyCrit(
    power.damage,
    stateAfterFirst,
    effect.damageType,
    context?.guaranteedCrit === true || physicalCritReady || hawkEyeCritReady,
    criticalMode === "random",
  );
  const kingbreaker = effect.damageType === "stun" && state.gearEffects.armorIncreasesStun > 0;
  const finalDamage = Math.round(
    criticalResult.damage +
      (kingbreaker ? state.enemyMitigation.armor * (context?.damageMultiplier ?? 1) : 0) +
      (context?.enemyHitFlatBonus ?? 0),
  );

  const tolltakerBypass =
    finalDamage > 0 && card && context?.origin !== "companion"
      ? readCombatFlag(stateAfterFirst, "nextAttackBlockBypass")
      : 0;
  const prepared = tolltakerBypass > 0 ? setFlag(stateAfterFirst, "nextAttackBlockBypass", 0) : stateAfterFirst;
  const result = resolveDamageAfterMitigation(
    prepared,
    effect,
    card,
    finalDamage,
    criticalResult.critical,
    physicalCritReady,
    kingbreaker,
    tolltakerBypass,
  );
  return hawkEyeCritReady && result.modifiedDamage > 0
    ? { ...result, nextState: setFlag(result.nextState, "hawkEyeReady", false) }
    : result;
}
