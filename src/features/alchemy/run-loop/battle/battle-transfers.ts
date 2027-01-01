import type { BattleCard } from "@/lib/game-data";
import { CARD_TRANSFER_CONFIG } from "@/lib/game-constants";
import { playBattleEvent } from "@/lib/audio";
import type { CardRect, CardTransfer } from "../../shared/types";
import type { BattleControllerContext } from "./battle-context";
import type { HandDrawSequenceDeps } from "./draw-sequence";
import { getCardRotation } from "./presentation/scene-geometry";
import { runPlaybackTask } from "./playback-task";
import {
  animateDiscardedHand,
  animateDrawnHand,
  animateReshuffle,
  type CardTransferAnimationDeps,
  type StableHandCardRectDeps,
} from "./card-transfer-animations";

export function createBattleTransferDeps(
  ctx: BattleControllerContext,
  isCurrentBattleSession: (session: number) => boolean,
) {
  const getPresentation = () => ctx.getPresentation();
  const scene = () => ctx.battleSceneRef.current;
  const measureHandCard = (cardKey: string): CardRect | null =>
    ctx.measureVisualCardRect(ctx.handCardRefs.current[cardKey] ?? null, scene());

  function createSequenceDeps(session: number) {
    const scope = ctx.playback.capture(session);
    const isActive = () => scope.isCurrent() && isCurrentBattleSession(session);
    const setHiddenHandCardKeys: CardTransferAnimationDeps["setHiddenHandCardKeys"] = (update) => {
      if (isActive()) getPresentation().setHiddenHandCardKeys(update);
    };
    const setTransferInProgress = (active: boolean) => {
      if (isActive()) getPresentation().setCardTransferInProgress(active);
    };

    function playTransferSound() {
      if (isActive() && ctx.battle.read().hasActiveBattle)
        playBattleEvent("drawTransfer", { volume: CARD_TRANSFER_CONFIG.soundVolume });
    }

    function runCardTransfer(transfer: Omit<CardTransfer, "id">, onComplete?: () => void): Promise<void> {
      if (!isActive()) return Promise.resolve();
      return runPlaybackTask<void>(
        scope.registerCancel,
        () => undefined,
        (task) => {
          const id = ctx.playback.nextTransferId();
          // Cancellation must remove this owned overlay even after revocation.
          // IDs are unique across generations, so this cannot clear a newer transfer.
          task.own(() => {
            getPresentation().setCardTransfers((current) => current.filter((item) => item.id !== id));
          });
          getPresentation().setCardTransfers((current) => [...current, { ...transfer, id }]);
          task.schedule(
            (callback) =>
              scope.setGameTimeout(
                callback,
                Math.round(transfer.duration * 1000) + CARD_TRANSFER_CONFIG.completionBufferMs,
              ),
            () =>
              task.complete(undefined, () => {
                if (isActive()) onComplete?.();
              }),
          );
        },
      );
    }

    const stableHandCardDeps: StableHandCardRectDeps = {
      measureHandCard: (key) => (isActive() ? measureHandCard(key) : null),
      registerCancel: scope.registerCancel,
      scheduleTimeout: scope.setTimeout,
    };

    const cardTransferDeps: CardTransferAnimationDeps = {
      isSessionActive: (id) => id === session && isActive(),
      measureDrawPile: () => (isActive() ? ctx.measureElementRect(ctx.drawPileRef.current, scene()) : null),
      measureDiscardPile: () =>
        isActive()
          ? ctx.measureElementRect(
              ctx.discardPileRef.current?.querySelector<HTMLElement>("[data-pile-top-card]") ??
                ctx.discardPileRef.current,
              scene(),
            )
          : null,
      measureHandCardRotation: (key) => (isActive() ? getCardRotation(ctx.handCardRefs.current[key] ?? null) : null),
      measureHandCard: stableHandCardDeps.measureHandCard,
      runCardTransfer,
      playTransferSound,
      playReshuffleSound: () => {
        if (isActive() && ctx.battle.read().hasActiveBattle) playBattleEvent("reshuffle", { volume: 0.8, rate: 1.15 });
      },
      waitForNextCard: (ms) => scope.wait(ms),
      setHiddenHandCardKeys,
      setTransferInProgress,
      stableHandCardDeps,
    };

    const drawDeps: HandDrawSequenceDeps = {
      playback: {
        waitForDelay: (id, ms) => (id === session && isActive() ? scope.wait(ms) : Promise.resolve(false)),
        beginDraw: (id, kind) => (id === session && isActive() ? ctx.playback.beginDraw(id, kind) : () => {}),
        waitForFrame: (id) => (id === session && isActive() ? ctx.playback.waitForFrame(id) : Promise.resolve(false)),
        get pendingDraws() {
          return isActive() ? ctx.playback.pendingDraws : 0;
        },
      },
      isSessionActive: cardTransferDeps.isSessionActive,
      animateDrawnHand: (cards, allHandCards, id) => animateDrawnHand(cards, allHandCards, id, cardTransferDeps),
      animateReshuffle: (discards, id) => animateReshuffle(discards, id, cardTransferDeps),
      setTransferInProgress,
      setHiddenHandCardKeys,
    };
    return { cardTransferDeps, drawDeps };
  }

  return {
    getDrawSequenceDeps: (session: number) => createSequenceDeps(session).drawDeps,
    animateDiscardedHand: (hand: BattleCard[], session: number) =>
      animateDiscardedHand(hand, session, createSequenceDeps(session).cardTransferDeps),
  };
}
