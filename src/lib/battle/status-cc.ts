import { writeCombatFlag } from "./action-context";
import { prepareCcReactions } from "./elemental-reaction-state";
import { recordEnemyAbilityActivation } from "./battle-metrics";
import { emitNoticeText, emitStatusText } from "./combat-text-events";
import { applyArmorReward } from "./player-rewards";
import type { DamageType, PlayerStatusId } from "@/lib/game-data";
import {
  BATTLE_CONFIG,
  COLD_EMBRACE_HEALING,
  FREEZE_THRESHOLD_FRACTION,
  MIN_CC_THRESHOLD_FRACTION,
  STATUS_CONFIG,
  STUN_THRESHOLD_FRACTION,
} from "../game-constants";
import type { BattleSnapshot, BattleState, CcState, CombatTextEvent } from "./types";
import { setEnemyStatus, setPlayerStatus } from "./status-state";
import { addEnemyMitigation } from "./enemy-mitigation-state";
import { hasEnemyTrait } from "./encounter-trait-state";
import { getBattleOutcome } from "./battle-outcome";
import { applyEnemyHealingWithCombatText } from "./enemy-healing";
import { isCcControlled, type ActiveCcKeyword } from "./crowd-control-policy";

const BASE_THRESHOLD_FRACTIONS = { stun: STUN_THRESHOLD_FRACTION, freeze: FREEZE_THRESHOLD_FRACTION };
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

export function decrementCcSkipTurns(prev: CcState): CcState {
  const next = {
    ...prev,
    stunSkipTurns: Math.max(0, prev.stunSkipTurns - 1),
    freezeSkipTurns: Math.max(0, prev.freezeSkipTurns - 1),
  };
  if (isCcControlled(prev) && !isCcControlled(next)) {
    return { ...next, cooldown: BATTLE_CONFIG.CC_IMMUNITY_DURATION };
  }
  return next;
}

function startCcSkip(
  cc: CcState,
  stat: ActiveCcKeyword,
  duration: number,
  target: "player" | "enemy",
  combatTexts: CombatTextEvent[],
): CcState {
  emitNoticeText(
    combatTexts,
    target,
    stat,
    stat === "stun" ? STATUS_CONFIG.CC_NOTICE_STUN : STATUS_CONFIG.CC_NOTICE_FREEZE,
  );
  const skipKey = stat === "stun" ? "stunSkipTurns" : "freezeSkipTurns";
  return { ...cc, [skipKey]: cc[skipKey] + duration };
}

function resolvePlayerCrowdControlTrigger(
  state: BattleState,
  stat: ActiveCcKeyword,
  combatTexts: CombatTextEvent[],
): BattleState {
  const stackValue = state.playerStatuses[stat];
  if (stackValue <= 0) return state;
  if (state.playerHealth <= 0 || stackValue < state.playerMaxHealth * BASE_THRESHOLD_FRACTIONS[stat]) {
    return state;
  }
  if (state.playerCC.cooldown > 0) {
    return setPlayerStatus(state, stat, 0);
  }
  const prevented = preventPlayerStunOrFreeze(state, stat, combatTexts);
  if (prevented) return setPlayerStatus(prevented, stat, 0);
  let nextState: BattleState = {
    ...setPlayerStatus(state, stat, 0),
    playerCC: startCcSkip(state.playerCC, stat, BATTLE_CONFIG.BASE_CC_DURATION, "player", combatTexts),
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
  // Stun takes priority when both thresholds are met. A skip leaves the other stack untouched.
  for (const stat of CC_TRIGGER_ORDER) {
    if (isCcControlled(state.playerCC)) break;
    state = resolvePlayerCrowdControlTrigger(state, stat, combatTexts);
  }
  return state;
}

function enemyCcThresholdFraction(state: Pick<BattleState, "talentEffects">, stat: ActiveCcKeyword): number {
  const reduction =
    stat === "stun" ? state.talentEffects.stunThresholdReduction : state.talentEffects.freezeThresholdReduction;
  return Math.max(MIN_CC_THRESHOLD_FRACTION, BASE_THRESHOLD_FRACTIONS[stat] - reduction);
}

/** Share of the buildup needed to Stun or Freeze a combatant at its current Health, from 0 to 1. */
export function getCcBuildupProgress(state: BattleSnapshot, target: "player" | "enemy", stat: ActiveCcKeyword): number {
  const needed =
    target === "player"
      ? state.playerMaxHealth * BASE_THRESHOLD_FRACTIONS[stat]
      : state.enemyHealth * enemyCcThresholdFraction(state, stat);
  const buildup = target === "player" ? state.playerStatuses[stat] : state.enemyStatuses[stat];
  return needed > 0 ? Math.min(1, buildup / needed) : 0;
}

interface EnemyCcTriggerCheckInput {
  state: BattleState;
  eligibility?: BattleState;
  stat: ActiveCcKeyword;
  preHitHealth: number;
  combatTexts: CombatTextEvent[];
}

export type EnemyCcTriggerResult = { kind: "skip"; state: BattleState } | { kind: "immune"; state: BattleState };

export function tryTriggerEnemyCc({
  state,
  eligibility = state,
  stat,
  preHitHealth,
  combatTexts,
}: EnemyCcTriggerCheckInput): EnemyCcTriggerResult | null {
  if (getBattleOutcome(state) !== null || isCcControlled(state.enemyCC)) return null;
  if (preHitHealth <= 0 || state.enemyStatuses[stat] < preHitHealth * enemyCcThresholdFraction(eligibility, stat))
    return null;
  const cleared = setEnemyStatus(state, stat, 0);
  if (state.enemyCC.cooldown > 0) return { kind: "immune", state: cleared };
  const extension =
    stat === "stun" ? state.talentEffects.stunDurationExtension : state.trinketEffects.freezeDurationExtension;
  const skipped = {
    ...cleared,
    enemyCC: startCcSkip(cleared.enemyCC, stat, BATTLE_CONFIG.BASE_CC_DURATION + extension, "enemy", combatTexts),
  };
  const prepared = prepareCcReactions(skipped, stat);
  return {
    kind: "skip",
    state: eligibility.talentEffects.archeryCritOnCrowdControl
      ? writeCombatFlag(prepared, "hawkEyeReady", true)
      : prepared,
  };
}
