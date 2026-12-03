import { applyDrawResult, drawFromState } from "./draw";
import { resolvePendingBattleReactions } from "./enemy-attack-damage";
import type { BattleState, CombatTextEvent } from "./types";
import { applyEmergencyWishForEmptyDraw } from "./wish";

export function settleEmergencyWishForEmptyDraw(
  state: BattleState,
  amount: number,
  texts: CombatTextEvent[],
): BattleState {
  const wished = applyEmergencyWishForEmptyDraw(state, amount, texts);
  // Only a new Wish has reactions to settle before the next reward.
  return wished === state ? state : resolvePendingBattleReactions(wished, texts);
}

export function drawRewardCardsWithEmergencyWish(
  state: BattleState,
  amount: number,
  texts: CombatTextEvent[],
): BattleState {
  const drawn = applyDrawResult(state, drawFromState(state, amount), texts);
  return settleEmergencyWishForEmptyDraw(drawn, amount, texts);
}
