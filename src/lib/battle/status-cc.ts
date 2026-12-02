import { prepareCcReactions } from "./elemental-reaction-state";
import { recordEnemyAbilityActivation } from "./battle-metrics";
import { emitNoticeText, emitStatusText } from "./combat-text-events";
import { applyArmorReward } from "./player-rewards";
import type { DamageType, PlayerStatusId } from "@/lib/game-data";
import {
  BATTLE_CONFIG,
  COLD_EMBRACE_HEALING,
  FREEZE_THRESHOLD_FRACTION,
  STATUS_CONFIG,
  STUN_THRESHOLD_FRACTION,
} from "../game-constants";
import type { BattleState, CcState, CombatTextEvent } from "./types";
import { setEnemyStatus, setPlayerStatus } from "./status-state";
import { addEnemyMitigation } from "./enemy-mitigation-state";
import { hasEnemyTrait } from "./encounter-trait-state";
import { getBattleOutcome } from "./battle-outcome";
import { applyEnemyHealingWithCombatText } from "./enemy-healing";
import { isCcControlled, type ActiveCcKeyword } from "./crowd-control-policy";

const CC_TRIGGER_ORDER = ["stun", "freeze"] as const;

export function preventPlayerStunOrFreeze(
  state: BattleState,
  stat: DamageType | PlayerStatusId,
  combatTexts: CombatTextEvent[],
): BattleState | undefined {
  if (!state.flags.preventStunOrFreeze || (stat !== "stun" && stat !== "freeze")) return;
  emitNoticeText(combatTexts, "player", stat, "", { signal: "immune" });
  return { ...state, flags: { ...state.flags, preventStunOrFreeze: false } };
}

export function finalizeCcSkipTurnDecrement(prev: CcState, next: CcState): CcState {
  if (isCcControlled(prev) && !isCcControlled(next)) {
    return { ...next, cooldown: BATTLE_CONFIG.CC_IMMUNITY_DURATION };
  }
  return next;
}

export interface PlayerCcTriggerInput {
  state: BattleState;
  stat: ActiveCcKeyword;
  stackValue: number;
  thresholdFraction: number;
  combatTexts: CombatTextEvent[];
}

export function resolvePlayerCrowdControlTrigger(input: PlayerCcTriggerInput): BattleState {
  const { state, stat, stackValue, thresholdFraction, combatTexts } = input;
  if (stackValue <= 0) return state;
  if (state.playerHealth <= 0 || stackValue < state.playerMaxHealth * thresholdFraction) {
    return state;
  }
  if (state.playerCC.cooldown > 0) {
    return setPlayerStatus(state, stat, 0);
  }
  const prevented = preventPlayerStunOrFreeze(state, stat, combatTexts);
  if (prevented) return setPlayerStatus(prevented, stat, 0);
  emitNoticeText(
    combatTexts,
    "player",
    stat,
    stat === "stun" ? STATUS_CONFIG.CC_NOTICE_STUN : STATUS_CONFIG.CC_NOTICE_FREEZE,
  );
  const skipKey = stat === "stun" ? "stunSkipTurns" : "freezeSkipTurns";
  let nextState: BattleState = {
    ...setPlayerStatus(state, stat, 0),
    playerCC: {
      ...state.playerCC,
      [skipKey]: state.playerCC[skipKey] + BATTLE_CONFIG.BASE_CC_DURATION,
    },
  };

  if (state.gearEffects.armorOnStunOrFreeze > 0) {
    const armorAmount = state.gearEffects.armorOnStunOrFreeze;
    nextState = applyArmorReward(nextState, armorAmount, combatTexts);
  }

  if (stat === "stun" && hasEnemyTrait(state, "concussion")) {
    nextState = { ...nextState, flags: { ...nextState.flags, concussionReady: true } };
    nextState = recordEnemyAbilityActivation(nextState, "concussion");
  }
  if (stat === "freeze" && hasEnemyTrait(state, "yeti")) {
    emitStatusText(combatTexts, "enemy", "block", 1);
    nextState = addEnemyMitigation(recordEnemyAbilityActivation(nextState, "yeti"), "block", 1);
  }
  if (stat === "freeze" && hasEnemyTrait(state, "ice-wraith") && getBattleOutcome(nextState) === null) {
    const healed = applyEnemyHealingWithCombatText(nextState, COLD_EMBRACE_HEALING, combatTexts, {
      skipFightPacing: true,
    });
    nextState =
      healed.enemyHealth > nextState.enemyHealth ? recordEnemyAbilityActivation(healed, "ice-wraith") : healed;
  }

  return nextState;
}

export function resolvePlayerCrowdControlTriggers(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  // Mirror the enemy guard in tryTriggerEnemyCc: while controlled, new buildup
  // banks for later instead of extending the skip or firing the other stat on
  // a follow-up packet of the same attack.
  for (const stat of CC_TRIGGER_ORDER) {
    // Stun takes priority; once controlled, bank the other stat for later.
    if (isCcControlled(state.playerCC)) break;
    state = resolvePlayerCrowdControlTrigger({
      state,
      stat,
      stackValue: state.playerStatuses[stat],
      thresholdFraction: stat === "stun" ? STUN_THRESHOLD_FRACTION : FREEZE_THRESHOLD_FRACTION,
      combatTexts,
    });
  }
  return state;
}

export interface EnemyCcTriggerCheckInput {
  preHitHealth: number;
  setupHealthDamage?: number;

  nextState: BattleState;
  stat: ActiveCcKeyword;
  stackValue: number;
  thresholdFraction: number;
  ccCooldown: number;
  skipDuration: number;
  combatTexts: CombatTextEvent[];
}

export type EnemyCcTriggerResult = { kind: "skip"; state: BattleState } | { kind: "immune"; state: BattleState };

export function tryTriggerEnemyCc(input: EnemyCcTriggerCheckInput): EnemyCcTriggerResult | null {
  const { preHitHealth, nextState, stat, stackValue, thresholdFraction, ccCooldown, skipDuration, combatTexts } = input;
  if (getBattleOutcome(nextState) !== null) return null;
  if (isCcControlled(nextState.enemyCC)) return null;
  if (preHitHealth <= 0 || stackValue < preHitHealth * thresholdFraction) return null;
  const cleared = setEnemyStatus(nextState, stat, 0);
  if (ccCooldown > 0) return { kind: "immune", state: cleared };
  const skipKey = stat === "stun" ? "stunSkipTurns" : "freezeSkipTurns";
  const state = {
    ...cleared,
    enemyCC: { ...cleared.enemyCC, [skipKey]: cleared.enemyCC[skipKey] + skipDuration },
  };
  emitNoticeText(
    combatTexts,
    "enemy",
    stat,
    stat === "stun" ? STATUS_CONFIG.CC_NOTICE_STUN : STATUS_CONFIG.CC_NOTICE_FREEZE,
  );
  return { kind: "skip", state: prepareCcReactions(state, stat, input.setupHealthDamage ?? 0) };
}
