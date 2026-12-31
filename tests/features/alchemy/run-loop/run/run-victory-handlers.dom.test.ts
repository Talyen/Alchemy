import { createCleanup } from "@/lib/cleanup";
import { makeTestCard } from "../../../../fixtures/cards";
import { createEmptyRewardState } from "@/lib/active-run-session";
import "../../../../helpers/mock-audio";
import {
  mutateGameplayForTest,
  replaceBattleForTest as setSyncedBattleState,
  resetAllTestStores,
  setRunProgress,
  setRunSession,
} from "../../../../helpers/run-domain-store-test";
import { createRunFlow } from "@/features/alchemy/run-loop/run/run-flow";
import { createVictoryHandlers } from "@/features/alchemy/run-loop/run/run-flow-victory";
import { applyRunDefeatTeardown } from "@/features/alchemy/shared/stores/commands/run-lifecycle";
import {
  readActiveRun,
  readBattle,
  readRunProfile,
  readRunSession,
} from "@/features/alchemy/shared/stores/session/run-reads";
import { useScreenTransitions } from "@/features/alchemy/shell/use-screen-transitions";
import { playGoldGain } from "@/lib/audio";
import { cardById } from "@/lib/game-data";
import { CONTENT_SYSTEMS } from "@/lib/content-systems/types";
import { BATTLE_END_TRANSITION_DELAY_MS, CARD_TO_DECK_MOTION } from "@/lib/game-constants";
import { emptyInventory } from "@/lib/homestead/inventory";
import { DESTINATIONS, ROUTE_SCREENS } from "@/lib/routing";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeFlowHandlerDeps } from "../../../../helpers/run-flow-handler-deps";
import { defaultGameSession } from "@/app/application-session";
vi.mock("@/features/alchemy/shared/stores/commands/run-lifecycle", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/features/alchemy/shared/stores/commands/run-lifecycle")>();
  return {
    ...actual,
    applyRunDefeatTeardown: vi.fn(),
  };
});

beforeEach(() => {
  resetAllTestStores();
  setRunSession({ hasActiveRun: true, activity: { kind: "rewards" } });
});

describe("createRunFlow victory paths", () => {
  it.each([false, true])("grants one Alchemist Potion across both reward screens (skip: %s)", (skip) => {
    const card = { id: "slash", title: "Slash", art: "", descriptionLines: [], cost: 1, effects: [] };
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.LABYRINTH, runDeck: [] });
    setRunSession({
      activeLabyrinthRewardModifiers: ["alchemist", "companion"],
      rewardState: {
        ...createEmptyRewardState(),
        choices: [card],
        lastVictoryEnemyType: "normal",
        lastVictoryContentSystem: "labyrinth",
      },
      companionRewardCards: [{ ...card, id: "wolf-companion" }],
    });
    const navigateTo = vi.fn();
    const handlers = createRunFlow(makeFlowHandlerDeps({ navigateTo }), defaultGameSession);
    if (skip) handlers.skipRewards();
    else handlers.claimRewardChoice(card.id);
    const onCommit = navigateTo.mock.calls[0]![1] as () => void;
    onCommit();
    if (skip) handlers.skipRewards();
    else handlers.claimRewardChoice("wolf-companion");
    expect(readActiveRun(defaultGameSession).runDeck.filter((entry) => entry.id.endsWith("-potion"))).toHaveLength(1);
  });

  it.each([false, true])("defeat commits immediately while presentation can be cancelled: %s", (cancelled) => {
    vi.useFakeTimers();
    using _scopeCleanup = createCleanup(() => vi.useRealTimers());

    setRunSession({ hasActiveRun: true });
    const setScreen = vi.fn();
    const { result } = renderHook(() => useScreenTransitions(defaultGameSession, ROUTE_SCREENS.BATTLE, setScreen));
    const handlers = createRunFlow(makeFlowHandlerDeps({ transition: result.current.transition }), defaultGameSession);
    act(() => handlers.handleBattleDefeat());
    act(() => vi.advanceTimersByTime(BATTLE_END_TRANSITION_DELAY_MS - 1));
    expect(setScreen).not.toHaveBeenCalled();
    expect(applyRunDefeatTeardown).toHaveBeenCalledOnce();
    if (cancelled) result.current.cancelPending();
    act(() => vi.advanceTimersByTime(1));
    expect(setScreen).toHaveBeenCalledTimes(cancelled ? 0 : 1);
    expect(applyRunDefeatTeardown).toHaveBeenCalledOnce();
    act(() => vi.advanceTimersByTime(BATTLE_END_TRANSITION_DELAY_MS));
    expect(applyRunDefeatTeardown).toHaveBeenCalledOnce();
  });

  it.each(["campaign", "labyrinth", "wildwood"] as const)(
    "manual End Run clears %s once and always shows the End Run screen",
    (contentSystemType) => {
      setRunProgress({ contentSystemType, runTalentXP: { physical: 10 }, gold: 42 });
      const transition = vi.fn();
      const handlers = createRunFlow(makeFlowHandlerDeps({ transition }), defaultGameSession);
      handlers.handleAbandonRun();
      expect(readRunSession(defaultGameSession).hasActiveRun).toBe(false);
      expect(readBattle(defaultGameSession).hasActiveBattle).toBe(false);
      expect(readRunProfile(defaultGameSession).gold).toBe(42);
      expect(readRunSession(defaultGameSession).runEndTalentXP.physical).toBeGreaterThan(0);
      const profile = structuredClone(readRunProfile(defaultGameSession));
      const transitionsAfterFirst = transition.mock.calls.length;
      handlers.handleAbandonRun();
      expect(readRunProfile(defaultGameSession)).toEqual(profile);
      expect(transition).toHaveBeenCalledWith(ROUTE_SCREENS.GAME_OVER, { immediate: true });
      expect(transition).not.toHaveBeenCalledWith(ROUTE_SCREENS.MENU, expect.anything());
      expect(transition.mock.calls.length).toBe(transitionsAfterFirst);
    },
  );

  it("endLabyrinthRun uses live content system, not a stale handler port", () => {
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.CAMPAIGN });
    const transition = vi.fn();
    const handlers = createRunFlow(
      makeFlowHandlerDeps({
        transition,
      }),
      defaultGameSession,
    );
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.LABYRINTH });
    handlers.endLabyrinthRun();
    expect(applyRunDefeatTeardown).toHaveBeenCalled();
    expect(transition).toHaveBeenCalledWith(ROUTE_SCREENS.GAME_OVER, expect.objectContaining({ immediate: true }));
  });

  it("routes Wildwood Companion rewards before completing the boss reward", () => {
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.WILDWOOD });
    const companion = makeTestCard({
      id: "wolf-companion",
      uid: 1,
      title: "Wolf Companion",
      descriptionLines: [],
      cost: 0,
    });
    setRunSession({
      rewardState: {
        ...createEmptyRewardState(),
        materials: { ...emptyInventory(), wood: 2 },
        lastVictoryEnemyType: "boss",
        lastVictoryContentSystem: "wildwood",
      },
      companionRewardCards: [companion],
      wildwoodDraft: {
        phase: "reward",
        draftChoices: [],
        remainingBossIds: [],
        previousBossId: null,
        currentBossId: null,
        currentCombatTraitIds: [],
        currentRewardTraitIds: ["companion"],
      },
    });
    const navigateTo = vi.fn();
    const woodBefore = readRunProfile(defaultGameSession).materialInventory.wood;

    const handlers = createRunFlow(makeFlowHandlerDeps({ navigateTo }), defaultGameSession);
    handlers.skipRewards();

    expect(navigateTo).toHaveBeenCalledWith(ROUTE_SCREENS.REWARDS, expect.any(Function));
    expect(readRunProfile(defaultGameSession).materialInventory.wood).toBe(woodBefore + 2);
    (navigateTo.mock.calls[0]![1] as () => void)();
    handlers.skipRewards();
    expect(readRunProfile(defaultGameSession).materialInventory.wood).toBe(woodBefore + 2);
  });

  it("waits for pending Wishes before committing the Wildwood reward handoff", () => {
    mutateGameplayForTest((draft) =>
      setSyncedBattleState(draft, {
        ...readBattle(defaultGameSession).battleState,
        enemyHealth: 0,
        wishOptions: [cardById.slash!],
        pendingMaterials: { ...emptyInventory(), gems: 2 },
      }),
    );
    setRunProgress({
      contentSystemType: CONTENT_SYSTEMS.WILDWOOD,
      runDeck: [],
      runPlayerHealth: 20,
      runMaxHealth: 20,
    });
    setRunSession({
      wildwoodDraft: {
        phase: "battle",
        draftChoices: [],
        remainingBossIds: [],
        previousBossId: null,
        currentBossId: "forge-golem",
        currentCombatTraitIds: [],
        currentRewardTraitIds: [],
      },
    });
    const handlers = createVictoryHandlers(makeFlowHandlerDeps(), defaultGameSession);
    const before = readRunProfile(defaultGameSession);
    expect(handlers.commitVictoryResult()).toBe(false);
    expect(readRunProfile(defaultGameSession)).toEqual(before);
    expect(readRunSession(defaultGameSession).activity.kind).toBe("battle");
    expect(readRunSession(defaultGameSession).wildwoodDraft?.phase).toBe("battle");
    mutateGameplayForTest((draft) =>
      setSyncedBattleState(draft, { ...readBattle(defaultGameSession).battleState, wishOptions: null }),
    );
    expect(handlers.commitVictoryResult()).toBe(true);
    const paid = readRunProfile(defaultGameSession);
    expect(paid.gold - before.gold).toBe(readRunSession(defaultGameSession).rewardFlow.state.gold);
    expect(paid.materialInventory.gems).toBe(before.materialInventory.gems + 2);
    expect(handlers.commitVictoryResult()).toBe(false);
    expect(readRunProfile(defaultGameSession)).toEqual(paid);
    expect(readRunSession(defaultGameSession).wildwoodDraft?.phase).toBe("reward");
    expect(readRunSession(defaultGameSession).activity.kind).toBe("rewards");
  });

  it("plays gold gain SFX when Wildwood victory persists in-combat gold", () => {
    setRunProgress({
      contentSystemType: CONTENT_SYSTEMS.WILDWOOD,
      gold: 10,
      runDeck: [],
      runPlayerHealth: 20,
      runMaxHealth: 20,
    });
    mutateGameplayForTest((draft) =>
      setSyncedBattleState(draft, {
        ...readBattle(defaultGameSession).battleState,
        gold: 15,
        enemyHealth: 0,
      }),
    );
    setRunSession({
      wildwoodDraft: {
        phase: "battle",
        draftChoices: [],
        remainingBossIds: [],
        previousBossId: null,
        currentBossId: "forge-golem",
        currentCombatTraitIds: [],
        currentRewardTraitIds: [],
      },
    });

    createVictoryHandlers(makeFlowHandlerDeps(), defaultGameSession).commitVictoryResult();

    expect(playGoldGain).toHaveBeenCalledOnce();
  });

  it("skips a resumed card reward without claiming its saved selection", () => {
    const card = { id: "slash", title: "Slash", art: "", descriptionLines: [], cost: 1, effects: [] };
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.CAMPAIGN, runDeck: [] });
    setRunSession({
      rewardState: {
        ...createEmptyRewardState(),
        choices: [card],
        selectedId: card.id,
        lastVictoryEnemyType: "normal",
        lastVictoryContentSystem: "campaign",
      },
      companionRewardCards: null,
    });
    const navigateTo = vi.fn();
    createRunFlow(makeFlowHandlerDeps({ navigateTo }), defaultGameSession).skipRewards();
    expect(readActiveRun(defaultGameSession).runDeck).toEqual([]);
    expect(navigateTo).toHaveBeenCalledTimes(1);
  });

  it("claims the clicked card instead of a different saved selection", () => {
    const first = { id: "slash", title: "Slash", art: "", descriptionLines: [], cost: 1, effects: [] };
    const second = { ...first, id: "bash", title: "Bash" };
    setRunProgress({ contentSystemType: CONTENT_SYSTEMS.CAMPAIGN, runDeck: [] });
    setRunSession({
      rewardState: {
        ...createEmptyRewardState(),
        choices: [first, second],
        selectedId: first.id,
        lastVictoryEnemyType: "normal",
        lastVictoryContentSystem: "campaign",
      },
      companionRewardCards: null,
    });
    createRunFlow(makeFlowHandlerDeps(), defaultGameSession).claimRewardChoice(second.id);
    expect(readActiveRun(defaultGameSession).runDeck.map((card) => card.id)).toEqual([second.id]);
  });

  it("claimRewardChoice ignores a second call while claim is in flight", () => {
    const card = makeTestCard({ id: "reward-card", uid: 1, title: "Reward Card", descriptionLines: [] });
    setRunProgress({
      contentSystemType: CONTENT_SYSTEMS.CAMPAIGN,
      runDeck: [],
    });
    setRunSession({
      rewardState: {
        ...createEmptyRewardState(),
        choices: [card],
        selectedId: card.id,
        destinations: [DESTINATIONS.NORMAL_COMBAT],
        lastVictoryEnemyType: "normal",
        lastVictoryContentSystem: "campaign",
      },
      companionRewardCards: null,
    });
    const navigateTo = vi.fn();
    const handlers = createRunFlow(makeFlowHandlerDeps({ navigateTo }), defaultGameSession);

    handlers.claimRewardChoice("reward-card");
    createRunFlow(makeFlowHandlerDeps({ navigateTo }), defaultGameSession).claimRewardChoice("reward-card");

    expect(readActiveRun(defaultGameSession).runDeck).toHaveLength(1);
    expect(navigateTo).toHaveBeenCalledTimes(1);
    expect(readRunSession(defaultGameSession).rewardFlow.claim.kind === "reward").toBe(true);

    expect(readRunSession(defaultGameSession).rewardFlow.state.destinations).toEqual([DESTINATIONS.NORMAL_COMBAT]);
    expect(readRunSession(defaultGameSession).rewardFlow.state.choices).toEqual([]);

    const onCommit = navigateTo.mock.calls[0][1] as () => void;
    onCommit();
    expect(readRunSession(defaultGameSession).rewardFlow.claim.kind === "reward").toBe(false);
    expect(readRunSession(defaultGameSession).rewardFlow.state.choices).toEqual([]);
  });

  it("claimRewardChoice commits the companion handoff before navigation", () => {
    const primary = makeTestCard({ id: "reward-card", uid: 1, title: "Reward Card", descriptionLines: [] });
    const companion = makeTestCard({
      id: "wolf-companion",
      uid: 2,
      title: "Wolf Companion",
      descriptionLines: [],
      cost: 0,
    });
    setRunProgress({
      contentSystemType: CONTENT_SYSTEMS.CAMPAIGN,
      runDeck: [],
    });
    setRunSession({
      rewardState: {
        ...createEmptyRewardState(),
        choices: [primary],
        gold: 5,
        selectedId: primary.id,
        destinations: [DESTINATIONS.NORMAL_COMBAT],
        lastVictoryEnemyType: "normal",
        lastVictoryContentSystem: "campaign",
      },
      companionRewardCards: [companion],
    });
    const navigateTo = vi.fn();
    const handlers = createRunFlow(makeFlowHandlerDeps({ navigateTo }), defaultGameSession);

    handlers.claimRewardChoice("reward-card");

    expect(navigateTo).toHaveBeenCalledWith(ROUTE_SCREENS.REWARDS, expect.any(Function), CARD_TO_DECK_MOTION.holdMs);
    expect(readActiveRun(defaultGameSession).runDeck.map((card) => card.id)).toEqual([primary.id]);
    expect(readRunSession(defaultGameSession).rewardFlow.claim.kind === "reward").toBe(true);

    expect(readRunSession(defaultGameSession).rewardFlow.state.choices).toEqual([companion]);
    expect(readRunSession(defaultGameSession).rewardFlow.companionCards).toBeNull();

    const onCommit = navigateTo.mock.calls[0]![1] as () => void;
    onCommit();

    expect(readRunSession(defaultGameSession).rewardFlow.claim.kind === "reward").toBe(false);
    expect(readRunSession(defaultGameSession).rewardFlow.companionCards).toBeNull();
    const companionChoices = readRunSession(defaultGameSession).rewardFlow.state.choices;
    expect(companionChoices.every((card) => "id" in card)).toBe(true);
    expect(companionChoices.map((card) => ("id" in card ? card.id : card.instanceId))).toEqual([companion.id]);
    expect(readRunSession(defaultGameSession).rewardFlow.state.selectedId).toBeNull();
    expect(readRunSession(defaultGameSession).rewardFlow.state.gold).toBe(0);
  });
});
