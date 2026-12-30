import { setRewardState } from "@/features/alchemy/shared/stores/commands/write/run-session";
import { readRewardActivity } from "@/lib/active-run-session";
import { setRunActivityForTest as setRunProgressActivity } from "../../../../helpers/run-domain-store-test";
import { shopItemSlotKey } from "@/lib/active-run-session";
import { createShopActions } from "@/features/alchemy/run-loop/shop/create-shop-actions";
import "../../../../helpers/mock-audio";
import { afterEach, expect, it, vi } from "vitest";
import { enterRunRoom } from "@/features/alchemy/run-loop/run/room-entry-commands";
import * as shopInitialization from "@/features/alchemy/run-loop/run/room-visit-initialization";
import { createGameSession, type GameSession } from "@/features/alchemy/shared/stores/session/game-session";
import { readGameplayState } from "@/features/alchemy/shared/stores/session/gameplay-state-reads";
import { acceptCommand, dispatchGameplayCommand } from "@/features/alchemy/shared/stores/session/gameplay-command";
import {
  applyRunDefeatTeardown,
  restoreRun,
  snapshotRun,
} from "@/features/alchemy/shared/stores/commands/run-lifecycle";
import { createNewRunInitialization } from "@/features/alchemy/run-setup/run/new-run-initialization";
import { canEnterLabyrinthNode } from "@/lib/content-systems/labyrinth/map-state";
import { readBattle, readRunSession } from "@/features/alchemy/shared/stores/session/run-reads";
import { subscribeRunSessionCommits } from "@/features/alchemy/shared/stores/commands/run-session-command";
import { createEmptyRewardState } from "@/lib/active-run-session";
import { parseActiveRun } from "@/lib/validation";
import * as battleEngine from "@/lib/battle";
import { getStartingDeck } from "@/lib/game-data";
import { DESTINATIONS, type Destination } from "@/lib/routing";
import type { LabyrinthNodeType } from "@/lib/content-systems/types";
import { gridLabyrinthMapFixture } from "../../../../fixtures/labyrinth-map";

const sessions: GameSession[] = [];
const nodeId = "labyrinth-floor-1-n0";
const cases = [
  [DESTINATIONS.NORMAL_COMBAT, "combat", "battle"],
  [DESTINATIONS.ELITE_COMBAT, "elite", "battle"],
  [DESTINATIONS.BOSS_COMBAT, "boss", "battle"],
  [DESTINATIONS.CAMPFIRE, "rest", "campfire"],
  [DESTINATIONS.TRANSMUTATION, "transmutation", "transmutation"],
  [DESTINATIONS.CARD_SHOP, "shop", "shop"],
  [DESTINATIONS.ALCHEMIST_SHOP, "alchemist", "alchemist"],
  [DESTINATIONS.TRINKET_SHOP, "trinket-shop", "trinket-shop"],
  [DESTINATIONS.GEAR_SHOP, "equipment-shop", "equipment-shop"],
  [DESTINATIONS.MYSTERY, "mystery", "mystery"],
  [DESTINATIONS.CORRUPTION, "corruption", "corruption"],
] as const;

function session(mode: "campaign" | "labyrinth", destination: Destination, nodeType: LabyrinthNodeType = "combat") {
  let instance = 0;
  const game = createGameSession({
    runtimeInputs: { generateRunSeed: () => 42, createInstanceId: () => `room-gear-${++instance}` },
  });
  sessions.push(game);
  dispatchGameplayCommand(
    (draft) => {
      draft.run.activeRun.contentSystemType = mode;
      draft.run.activeRun.runDeck = getStartingDeck("knight");
      setRunProgressActivity(draft, mode === "campaign" ? "destination" : "labyrinth-map");
      setRewardState(draft, { ...createEmptyRewardState(), destinations: [destination] });
      setRunProgressActivity(draft, mode === "campaign" ? "destination" : "labyrinth-map");
      if (mode === "labyrinth") {
        const map = gridLabyrinthMapFixture();
        const node =
          nodeType === "boss" ? Object.values(map.nodes).find((node) => node.type === "boss")! : map.nodes[nodeId]!;
        if (nodeType === "boss") {
          for (const other of Object.values(map.nodes)) if (other.id !== node.id) other.cleared = true;
        }
        node.type = nodeType;
        node.enemyId = nodeType === "boss" ? "forge-golem" : "goblin";
        node.modifiers = ["tempered"];
        node.rewardModifiers = ["generous"];
        draft.session.labyrinthMap = map;
        draft.session.selectedLabyrinthNodeId = node.id;
        draft.session.activeLabyrinthModifiers = ["winterborn"];
      }
      return acceptCommand();
    },
    undefined,
    game,
  );
  return game;
}

function enter(mode: "campaign" | "labyrinth", destination: Destination, game: GameSession) {
  return enterRunRoom(mode === "campaign" ? { kind: mode, destination } : { kind: mode }, game);
}

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(sessions.splice(0).map((game) => game.dispose()));
});

it.each(["campaign", "labyrinth"] as const)(
  "publishes complete %s rooms once and round-trips every activity through the existing save codec",
  (mode) => {
    for (const [destination, nodeType, screen] of cases) {
      const game = session(mode, destination, nodeType);
      const capabilities = createShopActions(game);
      // Retained screen commands must have no path to replace an activity or reset a shelf.
      for (const group of [
        capabilities,
        capabilities.merchant,
        capabilities.alchemist,
        capabilities.trinket,
        capabilities.equipment,
      ]) {
        expect(group, destination).not.toHaveProperty("initialize");
      }
      const before = readGameplayState(game);
      const observe = vi.fn(() => snapshotRun(game));
      const unsubscribe = subscribeRunSessionCommits(observe, game);
      const result = enter(mode, destination, game);
      expect(result?.screen, destination).toBe(screen);
      const committed = readGameplayState(game);
      expect(committed.revision, destination).toBe(before.revision + 1);
      expect(observe, destination).toHaveBeenCalledOnce();
      expect(committed.run.activeRun.runHistory, destination).toEqual([
        expect.objectContaining({ destination, completed: false }),
      ]);
      if (mode === "campaign") {
        expect(committed.run.activeRun.destinationIndexInAct, destination).toBe(1);
        expect(committed.run.activeRun.completedDestinations, destination).toEqual([destination]);
        expect(readRewardActivity(committed.session.activity).state.destinations, destination).toEqual([]);
        expect(committed.session.progressClaim, destination).toEqual({ kind: "idle" });
      } else {
        expect(committed.session.activeLabyrinthPendingNode, destination).toBe(before.session.selectedLabyrinthNodeId);
        expect(committed.session.activeLabyrinthModifiers, destination).toEqual(
          screen === "battle" ? ["tempered"] : [],
        );
        expect(committed.session.activeLabyrinthRewardModifiers, destination).toEqual(["generous"]);
        if (screen === "battle")
          expect(readBattle(game).battleState.currentEnemy.traits.map((trait) => trait.id)).toContain("tempered");
      }
      const activity = committed.session.activity;
      if (activity.kind === "campfire") expect(activity.data.offers).toHaveLength(3);
      if (activity.kind === "transmutation") expect(activity.data.transmutation?.choices.length).toBeGreaterThan(0);
      if (activity.kind === "mystery") expect(activity.data.mysteryEvent).not.toBeNull();
      expect(enter(mode, destination, game), destination).toBeNull();
      expect(readGameplayState(game), destination).toBe(committed);
      expect(observe, destination).toHaveBeenCalledOnce();
      unsubscribe();
      const saved = parseActiveRun(JSON.parse(JSON.stringify(snapshotRun(game))))!;
      expect(saved, destination).not.toBeNull();
      expect(saved.activity.kind, destination).toBe(screen);
      const restored = createGameSession();
      sessions.push(restored);
      restoreRun(saved, {}, {}, restored);
      expect(readRunSession(restored).activity, destination).toEqual(committed.session.activity);
      expect(parseActiveRun(JSON.parse(JSON.stringify(snapshotRun(restored)))), destination).toEqual(saved);
    }
  },
);

it.each(["campaign", "labyrinth"] as const)(
  "rolls back all %s room state and seeded draws after initialized shop data fails",
  (mode) => {
    const game = session(mode, DESTINATIONS.GEAR_SHOP, "equipment-shop");
    const before = readGameplayState(game);
    const committed = vi.fn();
    const unsubscribe = subscribeRunSessionCommits(committed, game);
    const initialize = shopInitialization.initializeShopVisit;
    vi.spyOn(shopInitialization, "initializeShopVisit").mockImplementation((draft, ...args) => {
      initialize(draft, ...args);
      expect(draft.session.activity.kind).toBe("equipment-shop");
      expect(draft.run.activeRun.rng.counters.shops).toBeGreaterThan(before.run.activeRun.rng.counters.shops);
      throw new Error("Shelf preparation failed");
    });
    expect(() => enter(mode, DESTINATIONS.GEAR_SHOP, game)).toThrow("Shelf preparation failed");
    expect(readGameplayState(game)).toBe(before);
    expect(snapshotRun(game).activity.kind).toBe(mode === "campaign" ? "destination" : "labyrinth-map");
    expect(committed).not.toHaveBeenCalled();
    unsubscribe();
    vi.restoreAllMocks();
    const result = enter(mode, DESTINATIONS.GEAR_SHOP, game);
    expect(result?.screen).toBe("equipment-shop");
  },
);

it.each(["campaign", "labyrinth"] as const)(
  "rolls back %s encounter selection, history, room counts, and RNG when opening resolution fails",
  (mode) => {
    const game = session(mode, DESTINATIONS.NORMAL_COMBAT);
    const before = readGameplayState(game);
    const resolve = battleEngine.resolveBattleStart;
    vi.spyOn(battleEngine, "resolveBattleStart").mockImplementation((...args) => {
      resolve(...args);
      throw new Error("Opening action failed");
    });
    expect(() => enter(mode, DESTINATIONS.NORMAL_COMBAT, game)).toThrow("Opening action failed");
    expect(readGameplayState(game)).toBe(before);
    expect(readBattle(game).hasActiveBattle).toBe(false);
  },
);

it("rejects stale Campaign choices and wrong-mode requests before consuming RNG", () => {
  const game = session("campaign", DESTINATIONS.CAMPFIRE);
  const before = readGameplayState(game);
  expect(enterRunRoom({ kind: "campaign", destination: DESTINATIONS.CARD_SHOP }, game)).toBeNull();
  expect(enterRunRoom({ kind: "labyrinth" }, game)).toBeNull();
  expect(readGameplayState(game)).toBe(before);
  dispatchGameplayCommand(
    (draft) => {
      setRunProgressActivity(draft, "rewards");
      return acceptCommand();
    },
    undefined,
    game,
  );
  const rewards = readGameplayState(game);
  expect(enterRunRoom({ kind: "campaign", destination: DESTINATIONS.CAMPFIRE }, game)).toBeNull();
  expect(readGameplayState(game)).toBe(rewards);
});

it("opens rooms in a new Labyrinth run started from the menu after a death", () => {
  const game = session("labyrinth", DESTINATIONS.NORMAL_COMBAT);
  expect(enter("labyrinth", DESTINATIONS.NORMAL_COMBAT, game)?.screen).toBe("battle");
  // The game menu leaves Journey's End without running its teardown.
  applyRunDefeatTeardown(game);
  createNewRunInitialization(
    { navigateTo: vi.fn(), resumeTo: vi.fn(), presentBattleStart: vi.fn(), onResumeWildwood: vi.fn() },
    game,
  ).initializeLabyrinthRun("knight");
  const started = readRunSession(game);
  expect(started).toMatchObject({
    activeLabyrinthPendingNode: null,
    selectedLabyrinthNodeId: null,
    activeLabyrinthModifiers: [],
    activeLabyrinthRewardModifiers: [],
  });
  dispatchGameplayCommand(
    (draft) => {
      const map = draft.session.labyrinthMap!;
      draft.session.selectedLabyrinthNodeId = Object.keys(map.nodes).find(
        (id) => map.nodes[id]!.type !== "entrance" && canEnterLabyrinthNode(started.labyrinthMap!, id),
      )!;
      return acceptCommand();
    },
    undefined,
    game,
  );
  expect(enterRunRoom({ kind: "labyrinth" }, game)).not.toBeNull();
});

it("retained shop capabilities cannot recreate a visit or expose a room-entry bypass", () => {
  const game = session("campaign", DESTINATIONS.CARD_SHOP);
  const shops = createShopActions(game);
  dispatchGameplayCommand(
    (draft) => {
      draft.runProfile.gold = 999;
      return acceptCommand();
    },
    undefined,
    game,
  );
  enter("campaign", DESTINATIONS.CARD_SHOP, game);
  const visit = readRunSession(game).activity;
  if (visit.kind !== "shop") throw new Error("Missing Card Shop");
  const card = visit.data.cards[0]!;
  expect(shops.merchant.buyCard(shopItemSlotKey(card.id, 0))).toBe(true);
  const before = readGameplayState(game);
  // Older capability objects exposed this bypass and reset purchased slots for free.
  const initialize = Reflect.get(shops, "initialize") as ((kind: "merchant") => void) | undefined;
  initialize?.("merchant");
  expect(readGameplayState(game)).toBe(before);
  expect(shops).not.toHaveProperty("initialize");
  for (const commands of [shops.merchant, shops.alchemist, shops.trinket, shops.equipment]) {
    expect(commands).not.toHaveProperty("initialize");
  }
  expect(enter("campaign", DESTINATIONS.CARD_SHOP, game)).toBeNull();
  expect(readGameplayState(game)).toBe(before);
});
