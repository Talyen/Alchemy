import { afterEach, expect, it, vi } from "vitest";
import { createCorruptionFlowHandlers } from "@/features/alchemy/run-loop/navigation/corruption-flow";
import { createGameSession, type GameSession } from "@/features/alchemy/shared/stores/session/game-session";
import { acceptCommand, dispatchGameplayCommand } from "@/features/alchemy/shared/stores/session/gameplay-command";
import { readGameplayState } from "@/features/alchemy/shared/stores/session/gameplay-state-reads";
import type { SessionFeedback } from "@/features/alchemy/shared/stores/session/game-session-types";
import * as animationPrefs from "@/lib/animation/animation-prefs";
import { cardById } from "@/lib/game-data";

let session: GameSession;
afterEach(() => {
  session.dispose();
  vi.restoreAllMocks();
});

function openAltar(feedback: Partial<SessionFeedback> = {}) {
  session = createGameSession({ runtimeInputs: { generateRunSeed: () => 123 }, feedback });
  dispatchGameplayCommand(
    (draft) => {
      draft.session.activity = { kind: "corruption", data: null };
      draft.run.activeRun.runDeck = [
        { ...cardById.slash!, uid: 1 },
        { ...cardById.slash!, uid: 2 },
      ];
      return acceptCommand();
    },
    undefined,
    session,
  );
  return createCorruptionFlowHandlers({ leaveVisit: vi.fn() }, session);
}

it("corrupts only the first chosen card, once per altar visit", () => {
  const altar = openAltar();
  altar.handleCorruptCard(0);

  const after = readGameplayState(session);
  expect(after.run.activeRun.runDeck.map((card) => Boolean(card.corrupted))).toEqual([true, false]);
  expect(after.session.activity).toMatchObject({ kind: "corruption", data: { corruptedCard: { corrupted: true } } });

  altar.handleCorruptCard(1);
  altar.handleCorruptCard(0);
  expect(readGameplayState(session)).toBe(after);
});

it("keeps the altar available when the chosen card no longer exists", () => {
  const altar = openAltar();
  const before = readGameplayState(session);
  altar.handleCorruptCard(2);
  expect(readGameplayState(session)).toBe(before);

  altar.handleCorruptCard(1);
  expect(readGameplayState(session).run.activeRun.runDeck.map((card) => Boolean(card.corrupted))).toEqual([
    false,
    true,
  ]);
});

it.each([
  { reduced: false, sound: "corrupt" },
  { reduced: true, sound: "corruptBurst" },
])("plays $sound when reduced motion is $reduced", ({ reduced, sound }) => {
  vi.spyOn(animationPrefs, "shouldReduceMotion").mockReturnValue(reduced);
  const playUISound = vi.fn();
  const altar = openAltar({ playUISound });
  altar.handleCorruptCard(0);
  expect(playUISound).toHaveBeenCalledExactlyOnceWith(sound);
});
