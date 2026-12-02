import { createCleanup } from "@/lib/cleanup";
import "../../../../helpers/mock-audio";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { battleSnapshot } from "@/lib/battle";
import { companionLibrary } from "@/lib/game-data";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { playTurnFrames } from "@/features/alchemy/run-loop/battle/end-turn-ui";
import type { BattlePresentationPort } from "@/features/alchemy/run-loop/battle/battle-presentation-store";
import { patchBattleState } from "../../../../fixtures/battle";
import { makeDrawSequenceDeps } from "./turn-orchestration-fixture";
import { installImmediateRafForTests } from "./battle-test-reset";

function makePresentation() {
  return {
    setDisplayedBattle: vi.fn(),
    showCombatTexts: vi.fn(),
    telegraphAttack: vi.fn(),
    telegraphCast: vi.fn(),
    enqueueCompanionActions: vi.fn(),
    waitForCompanionActions: vi.fn().mockResolvedValue(undefined),
  } as unknown as BattlePresentationPort;
}

function makeHasteFrame() {
  const before = patchBattleState({ playerStatuses: { haste: 1 } });
  const turn = endPlayerTurn(before);
  if (turn.kind !== "haste") throw new Error("Expected a haste turn for the fixture");
  return { before: battleSnapshot(before), turn, companion: null } as const;
}

describe("playTurnFrames", () => {
  installImmediateRafForTests();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("presents Dark Recovery earned at the next player turn", async () => {
    vi.useFakeTimers();
    using _scopeCleanup = createCleanup(() => vi.useRealTimers());

    const before = patchBattleState({ mana: 0, talentEffects: { manaAfterEmptyTurn: 1 }, rng: () => 0.99 });
    const turn = endPlayerTurn(before);
    const presentation = makePresentation();
    const playPromise = playTurnFrames(
      [{ before: battleSnapshot(before), turn, companion: null }],
      3,
      makeDrawSequenceDeps({ isSessionActive: () => true }),
      presentation,
    );
    await vi.runAllTimersAsync();
    await playPromise;

    expect(turn.state.mana).toBe(turn.state.maxMana + 1);
    expect(presentation.showCombatTexts).toHaveBeenCalledWith(
      expect.arrayContaining([{ target: "player", kind: "status", stat: "mana", amount: 1 }]),
    );
  });

  it("shows the hero's Bleed tick and updated Health before telegraphing the enemy's attack", async () => {
    const before = patchBattleState({
      playerHealth: 30,
      playerStatuses: { bleed: 3 },
      currentEnemy: { abilityIds: ["slash"] },
      rng: () => 0.99,
    });
    const turn = endPlayerTurn(before);
    const presentation = makePresentation();
    const deps = makeDrawSequenceDeps({ isSessionActive: () => true });

    await playTurnFrames([{ before: battleSnapshot(before), turn, companion: null }], 3, deps, presentation);

    expect(presentation.setDisplayedBattle).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ playerHealth: 27, playerStatuses: expect.objectContaining({ bleed: 0 }) }),
    );
    expect(presentation.showCombatTexts).toHaveBeenNthCalledWith(1, [
      expect.objectContaining({ target: "player", stat: "bleed", amount: 3, periodic: true }),
    ]);
    expect(presentation.showCombatTexts).toHaveBeenCalledBefore(vi.mocked(presentation.telegraphAttack));
  });

  it("reveals haste frames without enemy presentation", async () => {
    const frame = makeHasteFrame();
    const presentation = makePresentation();
    const deps = makeDrawSequenceDeps({ isSessionActive: () => true });

    await playTurnFrames([frame], 3, deps, presentation);

    if (frame.turn.combatTexts.length === 0) {
      // Unified feedback helper skips empty text batches (the store no-ops on them anyway).
      expect(presentation.showCombatTexts).not.toHaveBeenCalled();
    } else {
      expect(presentation.showCombatTexts).toHaveBeenCalledWith(frame.turn.combatTexts);
    }
    expect(presentation.setDisplayedBattle).toHaveBeenCalledWith(frame.turn.state);
    expect(presentation.enqueueCompanionActions).not.toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ kind: "attack" })]),
    );
    expect(presentation.telegraphCast).not.toHaveBeenCalled();
  });

  it("stops immediately when the session is no longer active", async () => {
    const frame = makeHasteFrame();
    const presentation = makePresentation();
    const deps = makeDrawSequenceDeps({ isSessionActive: () => false });

    await playTurnFrames([frame], 3, deps, presentation);

    expect(presentation.showCombatTexts).not.toHaveBeenCalled();
    expect(presentation.setDisplayedBattle).not.toHaveBeenCalled();
    expect(deps.animateDrawnHand).not.toHaveBeenCalled();
  });

  it("never mutates the resolved frames it replays", async () => {
    const frame = makeHasteFrame();
    const frozen = [{ ...frame, before: Object.freeze(frame.before), turn: Object.freeze(frame.turn) }];
    await expect(
      playTurnFrames(frozen, 3, makeDrawSequenceDeps({ isSessionActive: () => true }), makePresentation()),
    ).resolves.toBeUndefined();
  });

  it("keeps card input locked while a skipped player turn is presented", async () => {
    const frame = makeHasteFrame();
    const skipped = { ...frame, turn: { ...frame.turn, playerTurnSkipped: true } };
    const onHandDrawn = vi.fn();
    const deps = makeDrawSequenceDeps({ isSessionActive: () => true });
    const presentation = makePresentation();

    await playTurnFrames([skipped], 3, deps, presentation, { onHandDrawn });
    expect(onHandDrawn).not.toHaveBeenCalled();
    await playTurnFrames([frame], 3, deps, presentation, { onHandDrawn });
    expect(onHandDrawn).toHaveBeenCalledTimes(1);
  });

  it("keeps card input gated until delayed Companion playback completes", async () => {
    vi.useFakeTimers();
    using _scopeCleanup = createCleanup(() => vi.useRealTimers());

    const frame = makeHasteFrame();
    const companionTexts = [{ target: "enemy", kind: "damage", stat: "health", amount: 6 }] as const;
    const turn = {
      ...frame.turn,
      state: battleSnapshot(patchBattleState({ ...frame.turn.state, activeCompanion: companionLibrary.wolf })),
    };
    const companionState = patchBattleState({ ...turn.state, enemyHealth: 14 });
    const companionFrame = {
      ...frame,
      turn,
      companion: {
        id: "wolf",
        texts: [...companionTexts],
        state: battleSnapshot(companionState),
      },
    };
    const presentation = makePresentation();
    const deps = makeDrawSequenceDeps({ isSessionActive: () => true });
    const onHandDrawn = vi.fn();

    const playPromise = playTurnFrames([companionFrame], 3, deps, presentation, { onHandDrawn });
    await vi.advanceTimersByTimeAsync(0);

    // The hand is visible, but its Companion action still owns playback.
    expect(onHandDrawn).not.toHaveBeenCalled();
    // Companion attack has not triggered yet before 500ms
    expect(presentation.telegraphAttack).not.toHaveBeenCalled();

    // Advance by 500ms (0.5s)
    await vi.advanceTimersByTimeAsync(500);
    await playPromise;

    expect(onHandDrawn).toHaveBeenCalledTimes(1);
    expect(presentation.setDisplayedBattle).toHaveBeenCalledWith(companionFrame.companion.state);
    expect(presentation.enqueueCompanionActions).toHaveBeenCalledWith([expect.objectContaining({ kind: "attack" })]);
    expect(presentation.showCombatTexts).toHaveBeenCalledWith(expect.arrayContaining([...companionTexts]));
  });

  it("does not overwrite an externally superseded display during companion delay", async () => {
    vi.useFakeTimers();
    using _scopeCleanup = createCleanup(() => vi.useRealTimers());

    const frame = makeHasteFrame();
    const companionTexts = [{ target: "enemy", kind: "damage", stat: "health", amount: 6 }] as const;
    const turn = {
      ...frame.turn,
      state: battleSnapshot(patchBattleState({ ...frame.turn.state, activeCompanion: companionLibrary.wolf })),
    };
    const companionState = patchBattleState({ ...turn.state, enemyHealth: 14 });
    const companionFrame = {
      ...frame,
      turn,
      companion: {
        id: "wolf",
        texts: [...companionTexts],
        state: battleSnapshot(companionState),
      },
    };
    const presentation = makePresentation();
    const deps = makeDrawSequenceDeps({ isSessionActive: () => true });
    let cardPlayInProgress = true;

    const playPromise = playTurnFrames([companionFrame], 3, deps, presentation, {
      onHandDrawn: () => {
        // Card play begins immediately after hand draw
        cardPlayInProgress = true;
      },
      isCardPlayInProgress: () => cardPlayInProgress,
    });

    await vi.advanceTimersByTimeAsync(500);
    await playPromise;

    // Independent companion action and text still play.
    expect(presentation.enqueueCompanionActions).toHaveBeenCalledWith([expect.objectContaining({ kind: "attack" })]);
    expect(presentation.showCombatTexts).toHaveBeenCalledWith(expect.arrayContaining([...companionTexts]));
    // But displayedBattle was not overwritten with stale companion.state
    expect(presentation.setDisplayedBattle).not.toHaveBeenCalledWith(companionFrame.companion.state);
  });
});
