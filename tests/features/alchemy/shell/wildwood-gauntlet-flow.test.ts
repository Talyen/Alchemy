import "../../../helpers/mock-audio";

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRunFlow } from "@/features/alchemy/run-loop/run/run-flow";
import { createEmptyRewardState } from "@/lib/active-run-session";
import { createInitialWildwoodDraftState } from "@/lib/content-systems/wildwood/gauntlet";
import { readActiveRun, readRunSession } from "@/features/alchemy/shared/stores/session/run-reads";
import { resetRunDomainStore, setRunProgress, setRunSession } from "../../../helpers/run-domain-store-test";
import { makeFlowHandlerDeps } from "../../../helpers/run-flow-handler-deps";
import { CONTENT_SYSTEMS } from "@/lib/content-systems/types";
import { ROUTE_SCREENS } from "@/lib/routing";
import { createBattleStartCommands } from "@/features/alchemy/shared/stores/commands/battle-start-commands";
import { chooseWildwoodDraftCard, completeWildwoodDraft } from "@/features/alchemy/run-loop/run/wildwood-commands";
import { DRAFT_ROUNDS } from "@/lib/game-constants";
import { createWildwoodGauntletFlow } from "@/features/alchemy/run-loop/run/wildwood-gauntlet-flow";
import { restoreRun, snapshotRun } from "@/features/alchemy/shared/stores/commands/run-lifecycle";
import { cardById } from "@/lib/game-data";
import { defaultGameSession } from "@/app/application-session";
describe("Wildwood reward selection", () => {
  beforeEach(() => {
    resetRunDomainStore();
  });

  it("rejects an invalid reward without changing the Wildwood draft", () => {
    const wildwoodDraft = {
      ...createInitialWildwoodDraftState("knight", () => 0.5),
      phase: "reward" as const,
    };
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.WILDWOOD });
    setRunSession({
      activity: { kind: "rewards" },
      wildwoodDraft,
      rewardState: createEmptyRewardState(),
    });

    createRunFlow(makeFlowHandlerDeps(), defaultGameSession).claimRewardChoice("slash");

    expect(readRunSession(defaultGameSession).rewardFlow.state.selectedId).toBeNull();
    expect(readRunSession(defaultGameSession).wildwoodDraft).toEqual(wildwoodDraft);
  });
  it("commits removal and the next boss once without waiting for a rendered screen", () => {
    setRunProgress({
      contentSystemType: CONTENT_SYSTEMS.WILDWOOD,
      runDeck: Array.from({ length: 9 }, (_, uid) => ({ ...cardById["slash"]!, uid })),
    });
    setRunSession({
      hasActiveRun: true,
      activity: { kind: "wildwood-removal" },
      wildwoodDraft: { ...createInitialWildwoodDraftState("knight", () => 0.5), phase: "removal" },
    });
    const presentBattleStart = vi.fn();
    const flow = createWildwoodGauntletFlow(
      {
        navigateTo: vi.fn(),
        resumeTo: vi.fn(),
        presentBattleStart,
        clearCardHover: vi.fn(),
      },
      defaultGameSession,
    );
    flow.handleWildwoodRemoveCard(0);
    expect(readActiveRun(defaultGameSession).runDeck.map((card) => card.uid)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(readRunSession(defaultGameSession).wildwoodDraft?.phase).toBe("battle");
    const snapshot = snapshotRun(defaultGameSession);
    flow.handleWildwoodRemoveCard(0);
    expect(presentBattleStart).toHaveBeenCalledOnce();
    expect(readActiveRun(defaultGameSession).rng).toEqual(snapshot.rng);
    restoreRun(snapshot, {}, {}, defaultGameSession);
    expect(readRunSession(defaultGameSession).wildwoodDraft).toEqual(snapshot.wildwoodDraft);
    expect(readRunSession(defaultGameSession).activity.kind).toBe("battle");
    expect(readActiveRun(defaultGameSession).runDeck).toEqual(snapshot.runDeck);
  });

  it("drafts only offered cards, refreshing each offer until the deck is complete", () => {
    const offer = createInitialWildwoodDraftState("knight", () => 0.5);
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.WILDWOOD, characterId: "knight", runDeck: [] });
    setRunSession({ hasActiveRun: true, activity: { kind: "draft-deck" }, wildwoodDraft: offer });

    const untouched = snapshotRun(defaultGameSession);
    chooseWildwoodDraftCard("not-offered", defaultGameSession);
    expect(snapshotRun(defaultGameSession)).toEqual(untouched);

    const picked: string[] = [];
    for (let round = 0; round < DRAFT_ROUNDS; round++) {
      expect(completeWildwoodDraft(defaultGameSession)).toBe(false);
      const choice = readRunSession(defaultGameSession).wildwoodDraft!.draftChoices[0]!;
      picked.push(choice.id);
      chooseWildwoodDraftCard(choice.id, defaultGameSession);
      expect(readActiveRun(defaultGameSession).runDeck.map((card) => card.id)).toEqual(picked);
    }

    expect(readRunSession(defaultGameSession).wildwoodDraft!.draftChoices).toEqual([]);
    const complete = snapshotRun(defaultGameSession);
    chooseWildwoodDraftCard(picked.at(-1)!, defaultGameSession);
    expect(snapshotRun(defaultGameSession)).toEqual(complete);
    expect(completeWildwoodDraft(defaultGameSession)).toBe(true);
  });

  it("resumes a committed Wildwood battle without recreating it or consuming RNG", () => {
    setRunProgress({ contentSystemType: "wildwood", runDeck: [cardById.slash!] });
    setRunSession({
      hasActiveRun: true,
      activity: { kind: "draft-deck" },
      wildwoodDraft: {
        ...createInitialWildwoodDraftState("knight", () => 0.5),
        phase: "battle",
        currentBossId: "forge-golem",
        currentCombatTraitIds: ["tempered"],
      },
    });
    createBattleStartCommands(() => {}, defaultGameSession).startBossById({
      bossId: "forge-golem",
      wildwoodModifierId: "tempered",
    });
    const before = snapshotRun(defaultGameSession);
    const navigateTo = vi.fn(),
      resumeTo = vi.fn(),
      presentBattleStart = vi.fn();
    const flow = createWildwoodGauntletFlow(
      { navigateTo, resumeTo, presentBattleStart, clearCardHover: vi.fn() },
      defaultGameSession,
    );
    flow.resumeWildwoodRun();
    expect(resumeTo).toHaveBeenCalledExactlyOnceWith(ROUTE_SCREENS.BATTLE);
    expect(navigateTo).not.toHaveBeenCalled();
    expect(presentBattleStart).not.toHaveBeenCalled();
    expect(snapshotRun(defaultGameSession)).toEqual(before);
  });
});
