import type { BattleSnapshot } from "@/lib/battle";
import type { BattleCard } from "@/lib/game-data";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { getHandCardKey } from "./playable-hand";
import { logBattleError } from "./controller-utils";
import { markBattleStage } from "@/lib/performance/marks";
import { type HiddenHandCardKeys } from "./playable-hand";
import type { PlaybackLifetime } from "./playback-lifetime";

export interface HandDrawSequenceDeps {
  playback: Pick<PlaybackLifetime, "beginDraw" | "pendingDraws" | "waitForFrame" | "waitForDelay">;
  isSessionActive: (session: number) => boolean;
  animateDrawnHand: (cards: BattleCard[], allHandCards: BattleCard[], session: number) => Promise<void>;
  animateReshuffle?: (discards: BattleCard[], session: number) => Promise<void>;
  setTransferInProgress: (active: boolean) => void;
  setHiddenHandCardKeys: (update: (current: HiddenHandCardKeys) => Iterable<string>) => void;
}

/** The piles as last shown, before this draw. */
export type DrawPiles = Pick<BattleSnapshot, "deck" | "discard">;

export type DrawPresentationReveal = () => void;

function detectNewHandCards(oldHand: BattleCard[], newHand: BattleCard[]): BattleCard[] {
  if (oldHand.length === 0) return [...newHand];
  const oldUidSet = new Set<number>();
  let oldUndefinedRemaining = 0;
  for (const card of oldHand) {
    if (card.uid === undefined) oldUndefinedRemaining++;
    else oldUidSet.add(card.uid);
  }
  return newHand.filter((c) => {
    if (c.uid !== undefined) return !oldUidSet.has(c.uid);
    if (oldUndefinedRemaining > 0) {
      oldUndefinedRemaining -= 1;
      return false;
    }
    return true;
  });
}

/** The discards that became the Draw Pile, or none when it was not refilled. */
export function getReshuffledCards(piles: DrawPiles | undefined, newState: DrawPiles, drawn: number): BattleCard[] {
  if (!piles || newState.discard.length >= piles.discard.length) return [];
  return newState.deck.length + drawn > piles.deck.length ? piles.discard : [];
}

function getDrawnKeys(newHand: BattleCard[], drawnCards: BattleCard[]): Set<string> {
  const drawnSet = new Set(drawnCards);
  const keys = new Set<string>();
  for (let index = 0; index < newHand.length; index++) {
    const card = newHand[index];
    if (card && drawnSet.has(card)) {
      keys.add(getHandCardKey(card, index));
    }
  }
  return keys;
}

export async function runHandDrawSequence(
  oldHand: BattleCard[],
  newState: BattleSnapshot,
  onReveal: DrawPresentationReveal,
  session: number,
  deps: HandDrawSequenceDeps,
  drawnCardUids?: readonly number[],
  previousPiles?: DrawPiles,
): Promise<boolean> {
  if (!deps.isSessionActive(session)) return false;
  const received = detectNewHandCards(oldHand, newState.hand);
  const drawnCards =
    drawnCardUids === undefined
      ? received
      : received.filter((card) => card.uid !== undefined && drawnCardUids.includes(card.uid));
  if (drawnCards.length === 0) {
    if (deps.isSessionActive(session)) {
      onReveal();
    }
    return false;
  }
  const hiddenDrawKeys = getDrawnKeys(newState.hand, drawnCards);
  const finishDraw = deps.playback.beginDraw(session);
  try {
    deps.setTransferInProgress(true);
    markBattleStage("draw-start");
    deps.setHiddenHandCardKeys((current) => {
      const keys = new Set(current);
      for (const key of hiddenDrawKeys) keys.add(key);
      return keys;
    });
    onReveal();
    if (!(await deps.playback.waitForFrame(session)) || !deps.isSessionActive(session)) return false;
    if (!shouldReduceMotion()) {
      const reshuffled = getReshuffledCards(previousPiles, newState, drawnCards.length);
      if (reshuffled.length > 0) {
        await deps.animateReshuffle?.(reshuffled, session);
        if (!deps.isSessionActive(session)) return false;
      }
      await deps.animateDrawnHand(drawnCards, newState.hand, session);
    }
  } finally {
    finishDraw();
    // Deliberately skipped when the session died mid-draw: the abandoned
    // battle tears down its UI anyway, and the next battle resets the
    // presentation store, which clears these keys.
    if (deps.isSessionActive(session)) {
      markBattleStage("draw-end");
      deps.setTransferInProgress(deps.playback.pendingDraws > 0);
      deps.setHiddenHandCardKeys((current) => current.filter((key) => !hiddenDrawKeys.has(key)));
    }
  }
  return deps.isSessionActive(session);
}

export interface BattleDrawRequest {
  oldHand: BattleCard[];
  newState: BattleSnapshot;
  onReveal: DrawPresentationReveal;
  session: number;
  deps: HandDrawSequenceDeps;
  errorContext: string;
  onSettled?: () => void;
  drawnCardUids?: readonly number[];
  previousPiles?: DrawPiles;
}

export async function runBattleDraw(request: BattleDrawRequest): Promise<boolean> {
  try {
    return await runHandDrawSequence(
      request.oldHand,
      request.newState,
      request.onReveal,
      request.session,
      request.deps,
      request.drawnCardUids,
      request.previousPiles,
    );
  } catch (err) {
    logBattleError(request.errorContext, err);
    return false;
  } finally {
    request.onSettled?.();
  }
}
