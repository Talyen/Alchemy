import { playBattleCardResolved } from "@/lib/battle/card-play";
import type { BattleState } from "@/lib/battle/types";
import type { BattleCard } from "@/lib/game-data";

export function playFromHand(state: BattleState, card: BattleCard, remaining: readonly BattleCard[] = []) {
  return playBattleCardResolved({ ...state, hand: [card, ...remaining] }, card.id, 0);
}
