import type { EnemyAttackEffect } from "@/lib/game-data";
import { applyBlockReward, applyHealingWithCombatText } from "./player-rewards";
import { emitDamageText, emitNoticeText } from "./combat-text-events";
import { resolvePlayerHit } from "./hit-resolution";
import { resolveFollowUpHit } from "./follow-up-hit-resolution";
import { decayArmorAfterDamage } from "./status-helpers";
import {
  addForgeToPlayer,
  applyBlockDepletionRewards,
  applyPlayerDamageStatuses,
  checkHealthThresholds,
  shouldBlockPreventStatusBuildup,
} from "./status-player";
import type { BattleState, CombatTextEvent, CombatTextStat } from "./types";
import { playerHealthLostToDamage } from "./health-state";
import { getBattleOutcome, isPlayerDefeated } from "./battle-outcome";

function applyVanguardCrestAfterBlock(
  state: BattleState,
  blockAbsorb: number,
  remainingDamage: number,
  combatTexts: CombatTextEvent[],
): BattleState {
  if (
    state.flags.vanguardCrestUsedThisTurn ||
    state.trinketEffects.vanguardCrestForgeOnBlockAbsorb <= 0 ||
    blockAbsorb <= 0 ||
    remainingDamage !== 0
  ) {
    return state;
  }
  return addForgeToPlayer(
    { ...state, flags: { ...state.flags, vanguardCrestUsedThisTurn: true } },
    state.trinketEffects.vanguardCrestForgeOnBlockAbsorb,
    combatTexts,
  );
}

export function applyArmorLossAttackRetaliation(
  state: BattleState,
  armorLost: number,
  combatTexts: CombatTextEvent[],
): BattleState {
  return armorLost > 0 && getBattleOutcome(state) === null && state.gearEffects.stunOnArmorLostToAttack > 0
    ? resolveFollowUpHit(
        state,
        { source: "player-follow-up", damageType: "stun", amount: state.gearEffects.stunOnArmorLostToAttack },
        combatTexts,
      )
    : state;
}

function resolvePostDamageThresholds(
  state: BattleState,
  prevHealth: number,
  blockAbsorb: number,
  remainingDamage: number,
  actualDamage: number,
  isAttack: boolean,
  combatTexts: CombatTextEvent[],
): BattleState {
  const healthAfterHit = state.playerHealth;
  let armorLost = 0;
  // Decay the Armor present for the hit before threshold rewards grant new Armor.
  let nextState = decayArmorAfterDamage(state, actualDamage, "player", combatTexts, (amount) => {
    armorLost = amount;
  });
  if (isAttack) nextState = applyVanguardCrestAfterBlock(nextState, blockAbsorb, remainingDamage, combatTexts);
  nextState = checkHealthThresholds(prevHealth, healthAfterHit, nextState, combatTexts);
  if (isAttack) nextState = applyArmorLossAttackRetaliation(nextState, armorLost, combatTexts);
  if (armorLost > 0 && state.gearEffects.blockFromForgeOnArmorDecay > 0 && getBattleOutcome(nextState) === null) {
    nextState = applyBlockReward(nextState, state.playerStatuses.forge, combatTexts);
  }
  return nextState;
}

function recordPlayerHealthLost(
  prevState: BattleState,
  nextState: BattleState,
  damageType: CombatTextStat,
  combatTexts: CombatTextEvent[],
) {
  const healthLost = playerHealthLostToDamage(prevState, nextState);
  if (healthLost > 0) {
    const stat = damageType === "physical" ? "health" : damageType;
    emitDamageText(combatTexts, "player", stat, healthLost);
  }
}

function applyBlockDepletedHeal(
  prevState: BattleState,
  nextState: BattleState,
  combatTexts: CombatTextEvent[],
  isBlockDepleted: boolean,
  isAttack: boolean,
  settleReactions: (state: BattleState, combatTexts: CombatTextEvent[]) => BattleState,
): BattleState {
  if (isPlayerDefeated(nextState)) return nextState;
  // The hit depleted Block even if threshold or healing rewards refilled it.
  let finalState = applyBlockDepletionRewards(prevState, nextState, combatTexts, isBlockDepleted);
  if (isAttack && isBlockDepleted && prevState.gearEffects.stunOnBlockDepleted > 0 && finalState.enemyHealth > 0) {
    finalState = resolveFollowUpHit(
      finalState,
      { source: "player-follow-up", damageType: "stun", amount: prevState.gearEffects.stunOnBlockDepleted },
      combatTexts,
    );
  }

  finalState = settleReactions(finalState, combatTexts);
  if (isPlayerDefeated(finalState)) return finalState;

  if (isAttack && isBlockDepleted && prevState.gearEffects.saintfallRetribution > 0 && finalState.enemyHealth > 0) {
    finalState = resolveFollowUpHit(
      finalState,
      { source: "player-follow-up", damageType: "holy", amount: prevState.gearEffects.saintfallRetribution },
      combatTexts,
    );
    finalState = settleReactions(finalState, combatTexts);
    if (!isPlayerDefeated(finalState) && finalState.enemyHealth > 0) {
      finalState = applyHealingWithCombatText(finalState, prevState.gearEffects.saintfallRetribution, combatTexts);
    }
  }

  return finalState;
}

export function applyBlockedAttackRetaliation(
  state: BattleState,
  blockLost: number,
  combatTexts: CombatTextEvent[],
  blockDepleted: boolean,
): BattleState {
  if (state.enemyHealth <= 0 || state.playerHealth <= 0) return state;
  if (state.talentEffects.holyReflectionBlockLostPercent > 0) {
    return blockDepleted ? resolvePlayerHit(state, { source: "reflected-holy", blockLost }, combatTexts) : state;
  }
  return state;
}

export function applyPlayerDefensiveReactions(
  nextState: BattleState,
  effect: EnemyAttackEffect & { kind: "damage" },
  facts: {
    before: BattleState;
    mitigation: { blockAbsorb: number; remainingDamage: number; actualDamage: number };
    isBlockDepleted: boolean;
    isAttack: boolean;
  },
  combatTexts: CombatTextEvent[],
  settleReactions: (state: BattleState, combatTexts: CombatTextEvent[]) => BattleState,
): BattleState {
  const {
    before: state,
    mitigation: { blockAbsorb, remainingDamage, actualDamage },
    isBlockDepleted,
    isAttack,
  } = facts;
  const prevHealth = state.playerHealth;
  if (isAttack && blockAbsorb > 0 && state.gearEffects.blockReadiesFreePhysical > 0) {
    nextState = { ...nextState, uniqueGear: { ...nextState.uniqueGear, knightsAnswerReady: true } };
  }
  recordPlayerHealthLost(state, nextState, effect.damageType, combatTexts);

  if (
    nextState.enemyHealth > 0 &&
    nextState.playerHealth > 0 &&
    !shouldBlockPreventStatusBuildup(state, effect.damageType)
  ) {
    if (
      actualDamage > 0 &&
      nextState.playerCC.cooldown > 0 &&
      (effect.damageType === "stun" || effect.damageType === "freeze")
    ) {
      emitNoticeText(
        combatTexts,
        "player",
        effect.damageType,
        `Immune to ${effect.damageType === "stun" ? "Stun" : "Freeze"}`,
        { signal: "immune" },
      );
    }
    nextState = applyPlayerDamageStatuses(nextState, effect, actualDamage);
  }

  nextState = resolvePostDamageThresholds(
    nextState,
    prevHealth,
    blockAbsorb,
    remainingDamage,
    actualDamage,
    isAttack,
    combatTexts,
  );
  nextState = applyBlockDepletedHeal(state, nextState, combatTexts, isBlockDepleted, isAttack, settleReactions);

  return nextState;
}
