import { getBattleRng } from "@/lib/rng";
import type { BattleCard } from "@/lib/game-data";
import { createBattleEventRecorder } from "./battle-event-recorder";
import { battleSnapshot } from "./battle-snapshot";
import { getBattleOutcome } from "./battle-outcome";
import { canPlayCard, playBattleCardResolved, type CardPlayOptions } from "./card-play";
import { resolveTurnSequence, type BattleTurnFrame, type ResolvedBattleTurn } from "./enemy-turn";
import { chooseWishCard, reconcileDiscardChoice } from "./wish";
import type { BattleResolutionContext, BattleSnapshot, CombatTextEvent, CompanionActionCue } from "./types";

export interface ResolvedPlayerAction {
  state: BattleSnapshot;
  combatTexts: CombatTextEvent[];
  companionActions?: CompanionActionCue[];
  drawnCardUids?: number[];
}

export type BattleAction =
  | { kind: "card"; cardId: string; index: number; options?: CardPlayOptions }
  | { kind: "wish"; cardId: string; cardUid?: number }
  | { kind: "end-turn"; maxTurns?: number };

export type ResolvedBattleAction =
  | { kind: "rejected"; state: BattleSnapshot; reason: string }
  | { kind: "accepted"; action: "card"; card: BattleCard; resolution: ResolvedPlayerAction }
  | { kind: "accepted"; action: "wish"; resolution: ResolvedPlayerAction }
  | { kind: "accepted"; action: "end-turn"; resolution: ResolvedBattleTurn };

type TurnSummaryAction =
  | Extract<ResolvedBattleAction, { kind: "rejected" }>
  | { kind: "accepted"; action: "end-turn"; resolution: ReturnType<typeof resolveTurnSequence> };

/** The engine owns action acceptance for every host, before binding or drawing RNG. */
export function resolveBattleAction(
  snapshot: BattleSnapshot,
  action: Extract<BattleAction, { kind: "end-turn" }>,
  context: BattleResolutionContext,
  detail: "summary",
): TurnSummaryAction;
export function resolveBattleAction(
  snapshot: BattleSnapshot,
  action: BattleAction,
  context: BattleResolutionContext,
): ResolvedBattleAction;
export function resolveBattleAction(
  snapshot: BattleSnapshot,
  action: BattleAction,
  context: BattleResolutionContext,
  detail?: "summary",
): ResolvedBattleAction | TurnSummaryAction {
  const reject = (reason: string): ResolvedBattleAction => ({ kind: "rejected", state: snapshot, reason });
  const outcome = getBattleOutcome(snapshot);
  if (snapshot.turnPhase !== "player" && !(action.kind === "wish" && outcome === "victory"))
    return reject("It is not the player's turn");
  if (outcome === "defeat") return reject("The player is defeated");

  switch (action.kind) {
    case "card": {
      const card = snapshot.hand[action.index];
      if (
        !Number.isInteger(action.index) ||
        !card ||
        card.id !== action.cardId ||
        !canPlayCard(snapshot, card, action.index, action.options)
      )
        return reject("Card play is unavailable");
      const { hooks, events } = createBattleEventRecorder(context);
      const result = playBattleCardResolved(
        { ...snapshot, rng: getBattleRng(context), ...hooks },
        card.id,
        action.index,
        action.options,
      );
      return {
        kind: "accepted",
        action: "card",
        card,
        resolution: {
          state: battleSnapshot(reconcileDiscardChoice(result.state)),
          combatTexts: result.combatTexts,
          ...events,
        },
      };
    }
    case "wish": {
      // Pending choices may finish after an enemy defeat or while controlled.
      // They must settle before the next turn can begin.
      const matching = snapshot.wishOptions?.filter(
        (card) => card.id === action.cardId && (action.cardUid === undefined || card.uid === action.cardUid),
      );
      if (!matching?.length || (snapshot.flags.recoveringDiscard && matching.length > 1))
        return reject("Card choice is unavailable");
      const state = chooseWishCard({ ...snapshot, rng: getBattleRng(context) }, action.cardId, action.cardUid);
      return { kind: "accepted", action: "wish", resolution: { state: battleSnapshot(state), combatTexts: [] } };
    }
    case "end-turn": {
      if (snapshot.wishOptions || outcome !== null) return reject("Turn completion is unavailable");
      if (action.maxTurns !== undefined && (!Number.isInteger(action.maxTurns) || action.maxTurns <= 0))
        return reject("Turn budget must be a positive integer");
      const frames: BattleTurnFrame[] | undefined = detail === "summary" ? undefined : [];
      const summary = resolveTurnSequence(
        snapshot,
        { ...context, rng: getBattleRng(context) },
        action.maxTurns,
        frames,
      );
      return { kind: "accepted", action: "end-turn", resolution: frames ? { state: summary.state, frames } : summary };
    }
  }
}

// Convenience APIs retain their data-only result shapes; acceptance has one owner.
export function resolveBattleCard(
  snapshot: BattleSnapshot,
  cardId: string,
  index: number,
  context: BattleResolutionContext,
  options?: CardPlayOptions,
): ResolvedPlayerAction {
  const result = resolveBattleAction(
    snapshot,
    { kind: "card", cardId, index, ...(options ? { options } : {}) },
    context,
  );
  return result.kind === "accepted" && result.action === "card"
    ? result.resolution
    : { state: snapshot, combatTexts: [] };
}

export function resolveBattleWish(
  snapshot: BattleSnapshot,
  cardId: string,
  context: BattleResolutionContext,
  cardUid?: number,
): ResolvedPlayerAction {
  const result = resolveBattleAction(
    snapshot,
    { kind: "wish", cardId, ...(cardUid === undefined ? {} : { cardUid }) },
    context,
  );
  return result.kind === "accepted" && result.action === "wish"
    ? result.resolution
    : { state: snapshot, combatTexts: [] };
}

export function resolveBattleTurn(
  snapshot: BattleSnapshot,
  context: BattleResolutionContext,
  options?: { maxTurns: number },
): ResolvedBattleTurn {
  const result = resolveBattleAction(
    snapshot,
    { kind: "end-turn", ...(options ? { maxTurns: options.maxTurns } : {}) },
    context,
  );
  return result.kind === "accepted" && result.action === "end-turn"
    ? result.resolution
    : { state: snapshot, frames: [] };
}
