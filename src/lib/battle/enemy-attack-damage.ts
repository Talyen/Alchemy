import { applyCardHealing } from "./status-player";
import { resolveReactionAction } from "./action-context";
import { applyElementalReactionDamage } from "./elemental-reactions";
import type { EnemyAttackEffect } from "@/lib/game-data";
import { recordEnemyAbilityActivation } from "./battle-metrics";
import { applyEnemyHealingWithCombatText, processContagion } from "./enemy-healing";
import { emitDamageText } from "./combat-text-events";
import { computeLeechHeal } from "./stun-leech-resolution";
import { scaleByRoomMultiplier } from "./amount-helpers";
import { resolveFollowUpHit } from "./follow-up-hit-resolution";
import { preventPlayerStunOrFreeze, resolvePlayerCrowdControlTriggers } from "./status-cc";
import type { BattleState, CombatTextEvent } from "./types";
import { applyPlayerCombatDamage, playerHealthLostToDamage } from "./health-state";
import { isPlayerDefeated } from "./battle-outcome";
import { applyBlockReward } from "./player-rewards";
import { applyEnemyPurge } from "./enemy-purge";
import { getEnemyTraitSet, hasEnemyTrait } from "./encounter-trait-state";

import { applyBlockedAttackRetaliation, applyPlayerDefensiveReactions } from "./player-defensive-reactions";
import { calculateBlockAndArmorMitigation, prepareEnemyDamage } from "./enemy-damage-mitigation";
import type { EnemyDamageOptions } from "./enemy-damage-mitigation";

export function applyEnemyLeechHealing(
  state: BattleState,
  actualDamage: number,
  combatTexts: CombatTextEvent[],
): BattleState {
  const healAmount = computeLeechHeal(actualDamage);
  if (healAmount <= 0) return state;
  return applyEnemyHealingWithCombatText(state, healAmount, combatTexts, { skipFightPacing: true });
}

export interface EnemyDamageResult {
  state: BattleState;
  /** Magnitude before defensive reductions; determines contact independently of Health loss. */
  attemptedDamage: number;
  /** Damage after defenses, before Health clamping and death prevention. */
  resolvedDamage: number;
  healthDamage: number;
  /** Hit outcomes before defensive rewards refill Block or restore Health. */
  blockLost: number;
  healthAfterHit: number;
  landed: boolean;
  dodged: boolean;
  killed: boolean;
}

function resolveEnemyDamageEffectCore(
  state: BattleState,
  effect: EnemyAttackEffect & { kind: "damage" },
  combatTexts: CombatTextEvent[],
  options: EnemyDamageOptions = {},
): EnemyDamageResult {
  if (state.playerHealth <= 0 || state.enemyHealth <= 0)
    return {
      state,
      attemptedDamage: 0,
      resolvedDamage: 0,
      healthDamage: 0,
      blockLost: 0,
      healthAfterHit: state.playerHealth,
      landed: false,
      dodged: false,
      killed: false,
    };
  const { attemptedDamage, incomingDamage } = options.preparedDamage ?? prepareEnemyDamage(state, effect, options);
  const prevented = attemptedDamage > 0 && preventPlayerStunOrFreeze(state, effect.damageType, combatTexts);
  if (prevented)
    return {
      state: prevented,
      attemptedDamage,
      resolvedDamage: 0,
      healthDamage: 0,
      blockLost: 0,
      healthAfterHit: state.playerHealth,
      landed: false,
      dodged: false,
      killed: false,
    };
  const preDamageBlockStrip =
    attemptedDamage > 0 ? Math.min(state.playerStatuses.block, options.preDamageBlockStrip ?? 0) : 0;
  const hitState =
    preDamageBlockStrip > 0
      ? {
          ...state,
          playerStatuses: { ...state.playerStatuses, block: state.playerStatuses.block - preDamageBlockStrip },
        }
      : state;
  if (preDamageBlockStrip > 0) emitDamageText(combatTexts, "player", "block", preDamageBlockStrip, { impact: false });

  const mitigation = calculateBlockAndArmorMitigation(
    hitState,
    effect,
    { attemptedDamage, incomingDamage },
    combatTexts,
    options,
    state,
  );

  let attackState = hitState;
  if (mitigation.totalExtraBlock > 0) {
    if (effect.damageType === "physical" && hasEnemyTrait(state, "ogre"))
      attackState = recordEnemyAbilityActivation(attackState, "ogre");
    if (effect.damageType === "poison" && hasEnemyTrait(state, "giant-snake"))
      attackState = recordEnemyAbilityActivation(attackState, "giant-snake");
  }
  const damaged = applyPlayerCombatDamage(
    attackState,
    mitigation.actualDamage,
    "hostile",
    effect.damageType,
    { ignoreMitigation: true },
    combatTexts,
  );
  const blockLost = Math.min(mitigation.blockSpent + mitigation.totalExtraBlock, hitState.playerStatuses.block);
  const attackBlockLost = blockLost + preDamageBlockStrip;
  const isBlockDepleted = state.playerStatuses.block > 0 && attackBlockLost >= state.playerStatuses.block;
  // Capture the hit before defensive rewards restore Health or refill Block.
  const outcome = {
    attemptedDamage,
    resolvedDamage: mitigation.actualDamage,
    healthDamage: playerHealthLostToDamage(state, damaged),
    healthAfterHit: damaged.playerHealth,
    blockLost: attackBlockLost,
    landed: attemptedDamage > 0,
    dodged: false,
    killed: !isPlayerDefeated(state) && isPlayerDefeated(damaged),
  };
  const afterBlock = {
    ...damaged,
    playerStatuses: { ...damaged.playerStatuses, block: hitState.playerStatuses.block - blockLost },
  };
  const stunBonus = state.gearEffects.stunBuildupOnFullBlock;
  const prepared =
    stunBonus > 0 && options.triggerBlockRetaliation && mitigation.blockAbsorb > 0 && mitigation.remainingDamage === 0
      ? { ...afterBlock, flags: { ...afterBlock.flags, nextStunBuildupBonus: stunBonus } }
      : afterBlock;
  if (outcome.healthDamage > 0) {
    emitDamageText(
      combatTexts,
      "player",
      effect.damageType === "physical" ? "health" : effect.damageType,
      outcome.healthDamage,
    );
  }
  let nextState = applyPlayerDefensiveReactions(
    prepared,
    effect,
    { before: state, mitigation, isBlockDepleted, isAttack: options.source !== "trait" },
    combatTexts,
    resolvePendingBattleReactions,
  );
  nextState = processContagion(nextState, effect.damageType, outcome.attemptedDamage, combatTexts);
  if (nextState.enemyHealth <= 0 || nextState.playerHealth <= 0) return { state: nextState, ...outcome };

  nextState = resolvePlayerCrowdControlTriggers(nextState, combatTexts);
  if (effect.lifesteal && mitigation.actualDamage > 0) {
    nextState = applyEnemyLeechHealing(
      nextState,
      hasEnemyTrait(state, "ravenous") ? outcome.healthDamage : mitigation.actualDamage,
      combatTexts,
    );
    if (effect.damageType === "bleed") {
      nextState = {
        ...nextState,
        pendingEnemyBleedLeechHealing:
          nextState.pendingEnemyBleedLeechHealing +
          Math.max(0, nextState.playerStatuses.bleed - state.playerStatuses.bleed),
      };
    }
  }

  if (attackBlockLost > 0 && options.triggerBlockRetaliation) {
    nextState = applyBlockedAttackRetaliation(nextState, attackBlockLost, combatTexts, isBlockDepleted);
  }

  if (nextState.enemyHealth <= 0 || nextState.playerHealth <= 0) return { state: nextState, ...outcome };

  if (!options.skipTraitReactions && isBlockDepleted) {
    const traitSet = options.traitSet ?? getEnemyTraitSet(nextState);
    if (hasEnemyTrait(nextState, "earth-elemental", traitSet)) {
      nextState = processEnemyDamageEffect(
        nextState,
        { kind: "damage", damageType: "physical", amount: scaleByRoomMultiplier(nextState, 1) },
        combatTexts,
        { source: "trait", skipTraitReactions: true, traitSet },
      );
    }
  }

  return { state: nextState, ...outcome };
}

function resolvePendingCinderSkinReaction(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (!state.flags.pendingCinderSkinReaction) return state;
  const ready = {
    ...state,
    flags: { ...state.flags, cinderSkinUsedThisTurn: true, pendingCinderSkinReaction: false },
  };
  if (ready.enemyHealth <= 0) return ready;
  return resolveEnemyDamageEffectCore(
    recordEnemyAbilityActivation(ready, "cinder-skin"),
    { kind: "damage", damageType: "burn", amount: scaleByRoomMultiplier(ready, 1) },
    combatTexts,
    { source: "trait" },
  ).state;
}

function resolvePendingEmberwakeDamage(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (!state.flags.pendingEmberwakeDamage) return state;
  const ready = { ...state, flags: { ...state.flags, pendingEmberwakeDamage: false } };
  if (ready.enemyHealth <= 0) return ready;
  return resolveFollowUpHit(
    ready,
    { source: "player-follow-up", damageType: "burn", amount: ready.gearEffects.burnOnDeathsDoorEntry },
    combatTexts,
  );
}

function hasPendingBattleReactions(state: BattleState): boolean {
  return (
    state.reactions.pendingToxicShock > 0 ||
    state.flags.pendingCinderSkinReaction ||
    state.flags.pendingEmberwakeDamage ||
    state.flags.pendingDeathgripBlock ||
    state.flags.pendingDisruptingPurge ||
    state.flags.pendingBalmHealing > 0
  );
}

function drainPendingBattleReactions(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  let nextState = state;
  do {
    if (nextState.flags.pendingBalmHealing > 0) {
      const amount = nextState.flags.pendingBalmHealing;
      nextState = { ...nextState, flags: { ...nextState.flags, pendingBalmHealing: 0 } };
      if (!isPlayerDefeated(nextState)) nextState = applyCardHealing(nextState, amount, combatTexts);
    }
    if (nextState.reactions.pendingToxicShock > 0) {
      const damage = nextState.reactions.pendingToxicShock;
      nextState = { ...nextState, reactions: { ...nextState.reactions, pendingToxicShock: 0 } };
      nextState = applyElementalReactionDamage(nextState, { id: "toxicShock", damage }, combatTexts);
    }
    if (nextState.flags.pendingDeathgripBlock) {
      nextState = { ...nextState, flags: { ...nextState.flags, pendingDeathgripBlock: false } };
      if (!isPlayerDefeated(nextState))
        nextState = applyBlockReward(nextState, nextState.gearEffects.blockOnDeathsDoorEntry, combatTexts);
    }
    nextState = resolvePendingCinderSkinReaction(nextState, combatTexts);
    nextState = resolvePendingEmberwakeDamage(nextState, combatTexts);
    if (nextState.flags.pendingDisruptingPurge) {
      nextState = {
        ...nextState,
        flags: { ...nextState.flags, pendingDisruptingPurge: false },
      };
      if (!isPlayerDefeated(nextState)) nextState = applyEnemyPurge(nextState, 1, combatTexts);
    }
  } while (hasPendingBattleReactions(nextState));
  return nextState;
}

export function resolveEnemyDamageEffect(
  state: BattleState,
  effect: EnemyAttackEffect & { kind: "damage" },
  combatTexts: CombatTextEvent[],
  options: EnemyDamageOptions = {},
): EnemyDamageResult {
  const result = resolveEnemyDamageEffectCore(state, effect, combatTexts, options);
  const settled = resolvePendingBattleReactions(result.state, combatTexts);
  return settled === result.state ? result : { ...result, state: settled };
}

export function processEnemyDamageEffect(
  state: BattleState,
  effect: EnemyAttackEffect & { kind: "damage" },
  combatTexts: CombatTextEvent[],
  options: EnemyDamageOptions = {},
): BattleState {
  return resolveEnemyDamageEffect(state, effect, combatTexts, options).state;
}

export function resolvePendingBattleReactions(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (!hasPendingBattleReactions(state)) return state;
  return resolveReactionAction(state, (current) => ({ state: drainPendingBattleReactions(current, combatTexts) }))
    .state;
}
