import "../../helpers/mock-audio";
import {
  mutateGameplayForTest,
  initializeBattleForTest as initializeActiveBattle,
  resetRunDomainStore,
} from "../../helpers/run-domain-store-test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as battle from "@/lib/battle";
import * as random from "@/lib/rng";
import { simulateBattle, type BattleSimulationConfig } from "@/lib/balance";
import {
  commitBattleWish,
  commitCardPlay,
  commitEndTurn,
} from "@/features/alchemy/shared/stores/commands/battle-commands";
import { createBattleStartCommands } from "@/features/alchemy/shared/stores/commands/battle-start-commands";
import { defaultHomesteadEffects } from "@/lib/homestead/defaults";
import { readActiveRun, readBattle } from "@/features/alchemy/shared/stores/session/run-reads";
import { makeTestCard } from "../../fixtures/battle";
import { cardById } from "@/lib/game-data";
import { defaultGameSession } from "@/app/application-session";

type Action = (
  | { kind: "play"; cardId: string; index: number }
  | { kind: "wish"; cardId: string; cardUid: number | undefined }
  | { kind: "end"; frames: battle.BattleTurnFrame[] }
) & { state: battle.BattleSnapshot; counter: number };

beforeEach(resetRunDomainStore);

function recordSimulation(config: BattleSimulationConfig, patch: Partial<battle.BattleSnapshot> = {}) {
  let world!: random.RunRngState;
  let opening!: battle.BattleSnapshot;
  let originalOpening!: battle.BattleSnapshot;
  let openingOptions!: Parameters<typeof battle.resolveBattleStart>[0];
  let openingCounter = 0;
  const actions: Action[] = [];
  const makeRng = random.createRunStateRng;
  vi.spyOn(random, "createRunStateRng").mockImplementation((state, stream) => {
    world = state;
    return makeRng(state, stream);
  });
  const start = battle.resolveBattleStart;
  vi.spyOn(battle, "resolveBattleStart").mockImplementation((options, context) => {
    const result = start(options, context);
    originalOpening = result.state;
    openingOptions = options;
    opening = { ...result.state, ...patch };
    openingCounter = world.counters.world;
    return { ...result, state: opening };
  });
  const resolve = battle.resolveBattleAction;
  vi.spyOn(battle, "resolveBattleAction").mockImplementation((state, action, context) => {
    const result = resolve(state, action, context);
    if (result.kind === "rejected") throw new Error(`Simulation action rejected: ${result.reason}`);
    const committed = { state: result.resolution.state, counter: world.counters.world };
    if (action.kind === "card")
      actions.push({ kind: "play", cardId: action.cardId, index: action.index, ...committed });
    else if (action.kind === "wish")
      actions.push({ kind: "wish", cardId: action.cardId, cardUid: action.cardUid, ...committed });
    else if (result.action === "end-turn")
      actions.push({ kind: "end", frames: result.resolution.frames, ...committed });
    return result;
  });
  const result = simulateBattle(config);
  vi.restoreAllMocks();

  return { result, actions, opening, originalOpening, openingOptions, openingCounter };
}

function replaySimulation(config: BattleSimulationConfig, patch: Partial<battle.BattleSnapshot> = {}) {
  const { result, actions, opening, originalOpening, openingOptions, openingCounter } = recordSimulation(config, patch);
  mutateGameplayForTest((draft) => {
    const run = draft.run.activeRun;
    run.characterId = config.characterId;
    draft.session.activity = { kind: "idle" };
    run.rng = random.createRunRngState(config.seed ?? 1);
    run.roomsEncountered = (openingOptions.totalRooms ?? 0) - 1;
    run.runDeck = openingOptions.runDeck;
    run.runPlayerHealth = openingOptions.playerHealth!;
    run.runMaxHealth = openingOptions.maxHealth!;
    run.runBoons = openingOptions.trinketIds ?? [];
    draft.runProfile.gold = openingOptions.gold ?? 0;
    draft.runProfile.unlockedTalents = {};
    draft.runProfile.effects = { ...defaultHomesteadEffects };
    draft.profile.discoveredCardIds = [];
  });
  createBattleStartCommands(() => {}, defaultGameSession).startBattle({
    enemyId: config.enemyId,
    modifiers: config.difficultyModifiers ?? [],
  });
  // Live battles omit report instrumentation; all gameplay and RNG must agree.
  const { battleMetrics: _metrics, ...openingGameplay } = originalOpening;
  expect(readBattle(defaultGameSession).battleState, "opening snapshot").toEqual(openingGameplay);
  expect(readActiveRun(defaultGameSession).rng.counters.world, "opening world RNG").toBe(openingCounter);
  expect(readActiveRun(defaultGameSession).runGoldEarned, "opening Gold earnings").toBe(
    originalOpening.gold - (openingOptions.gold ?? 0),
  );
  mutateGameplayForTest((draft) => {
    draft.run.activeRun.rng = random.createRunRngState(config.seed ?? 1);
    draft.run.activeRun.rng.counters.world = openingCounter;
    draft.runProfile.gold = opening.gold;
    initializeActiveBattle(draft, opening);
  });
  for (const [index, action] of actions.entries()) {
    if (action.kind === "play")
      expect(
        commitCardPlay(readBattle(defaultGameSession).battleState, action.index, action.cardId, defaultGameSession),
      ).not.toBeNull();
    else if (action.kind === "wish")
      expect(
        commitBattleWish(readBattle(defaultGameSession).battleState, action.cardId, defaultGameSession, action.cardUid),
      ).not.toBeNull();
    else commitEndTurn(readBattle(defaultGameSession).battleState, defaultGameSession);
    expect(readBattle(defaultGameSession).battleState, `snapshot after action ${index}: ${action.kind}`).toEqual(
      action.state,
    );
    expect(
      readActiveRun(defaultGameSession).rng.counters.world,
      `world RNG after action ${index}: ${action.kind}`,
    ).toBe(action.counter);
  }
  return { result, actions };
}

const heldDeck = Array.from({ length: 8 }, (_, index) => makeTestCard({ id: `held-${index}`, cost: 99 }));
const base: BattleSimulationConfig = {
  characterId: "knight",
  enemyId: "skeleton",
  seed: 24,
  loadoutMode: "bare",
  playerMaxHealth: 1000,
  maxTurns: 3,
  depth: 1,
  difficultyModifiers: [{ kind: "start-companion", companionId: "golden-retriever" }],
};

describe("simulator and live command parity", () => {
  it("resolves both Eager Pack opening actions before drawing and returns serializable feedback", () => {
    const result = battle.resolveBattleStart(
      {
        runDeck: heldDeck,
        currentEnemy: battle.defaultBattleState().currentEnemy,
        difficultyModifiers: base.difficultyModifiers,
        contentSystemType: "labyrinth",
        encounterBenefits: ["eager-pack"],
      },
      { rng: random.createRunStreamRng(24) },
    );
    expect(result.state.gold).toBe(2);
    expect(result.companion?.state.hand).toHaveLength(0);
    expect(result.state.hand).toHaveLength(4);
    expect(result.companion?.texts).toEqual([
      { target: "player", kind: "status", stat: "gold", amount: 1, feedback: "secondary", companionActionId: 1 },
      { target: "player", kind: "status", stat: "gold", amount: 1, feedback: "secondary", companionActionId: 2 },
    ]);
    expect(structuredClone(result)).toEqual(result);
  });
  it("replays random card and Wish decisions without advancing combat RNG for the decisions", () => {
    const config: BattleSimulationConfig = {
      ...base,
      deck: Array.from({ length: 8 }, (_, index) =>
        makeTestCard({
          id: `wish-${index}`,
          cost: 1,
          consume: true,
          effects: [{ kind: "wish", amount: 1 }],
        }),
      ),
    };
    const { result, actions } = replaySimulation(config);
    expect(simulateBattle(config)).toEqual(result);
    expect(actions.some((action) => action.kind === "wish")).toBe(true);
    expect(actions.some((action) => action.kind === "play")).toBe(true);
    expect(actions.some((action) => action.kind === "end")).toBe(true);
  });

  it("skips Companion rewards on controlled turns and preserves the same seeded draws", () => {
    const { result, actions } = replaySimulation(
      { ...base, deck: heldDeck },
      {
        playerCC: { stunSkipTurns: 3, freezeSkipTurns: 0, cooldown: 0 },
      },
    );
    const ended = actions.find((action) => action.kind === "end");
    expect(ended?.kind).toBe("end");
    if (ended?.kind !== "end") throw new Error("Expected an end-turn action");
    expect(ended.frames.map((frame) => frame.turn.playerTurnSkipped)).toEqual([true, true, false]);
    expect(ended.frames.filter((frame) => frame.companion)).toHaveLength(1);
    expect(result.combatGoldEarned).toBe(2); // Opening action plus the first playable turn.
    expect(result.turns).toBe(3);
  });

  it("replays the exact Rekindle instance selected during simulation", () => {
    const copies = [
      { ...cardById.fireball!, uid: 150, cost: 2 },
      { ...cardById.fireball!, uid: 151, cost: 0 },
    ];
    const { actions } = replaySimulation(
      { ...base, deck: heldDeck, maxTurns: 1 },
      {
        discard: copies,
        wishOptions: copies,
        flags: { ...battle.defaultBattleState().flags, recoveringDiscard: true },
        nextCardUid: 152,
      },
    );
    const wish = actions.find((action) => action.kind === "wish");
    expect(wish).toMatchObject({ cardId: "fireball", cardUid: 151 });
    if (wish?.kind === "wish") expect(wish.state.hand).toContainEqual(copies[1]);
  });

  it("reports the same earned Gold as a live battle that spends Gold on Coin Offering", () => {
    const { result } = replaySimulation({
      ...base,
      gold: 20,
      deck: Array.from({ length: 8 }, () => cardById["coin-offering"]!),
      maxTurns: 1,
    });
    expect(result.cardsPlayed["coin-offering"]).toBeGreaterThan(0);
    const earned = readActiveRun(defaultGameSession).runGoldEarned;
    expect(earned).toBeGreaterThan(0);
    expect(result.combatGoldEarned).toBe(earned);
  });

  it("runs the opening Library Owl before the shared hand draw", () => {
    const { actions } = replaySimulation({
      ...base,
      deck: heldDeck,
      maxTurns: 1,
      difficultyModifiers: [{ kind: "start-companion", companionId: "library-owl" }],
    });
    expect(actions).toHaveLength(1);
    expect(actions[0]?.kind).toBe("end");
  });

  it("replays Spellrending turn-start rolls with identical live combat state and RNG", () => {
    const runs = [24, 25, 26].map((seed) => {
      resetRunDomainStore();
      return replaySimulation(
        { ...base, seed, enemyId: "living-armor", deck: heldDeck, maxTurns: 6 },
        { gearEffects: { ...battle.defaultBattleState().gearEffects, turnStartPurgeChance: 25, blockOnPurge: 1 } },
      );
    });
    expect(
      runs.some(({ actions }) =>
        actions.some(
          (action) =>
            action.kind === "end" &&
            action.frames.some((frame) =>
              frame.turn.combatTexts.some((text) => text.kind === "notice" && text.signal === "purge"),
            ),
        ),
      ),
    ).toBe(true);
  });

  it("caps forced skips without granting a Companion action or exceeding the round budget", () => {
    const { result, actions } = recordSimulation(
      { ...base, deck: heldDeck, maxTurns: 2 },
      {
        playerCC: { stunSkipTurns: 3, freezeSkipTurns: 0, cooldown: 0 },
      },
    );
    expect(result).toMatchObject({ outcome: "timeout", turns: 2, combatGoldEarned: 1 });
    expect(actions).toHaveLength(1);
    const action = actions[0];
    if (action?.kind !== "end") throw new Error("Expected an end-turn action");
    expect(action.frames).toHaveLength(2);
    expect(action.frames.every((frame) => frame.turn.playerTurnSkipped && frame.companion === null)).toBe(true);
    expect(action.state.playerCC.stunSkipTurns).toBe(1);
  });

  it("ends both hosts at lethal enemy damage without another Companion action", () => {
    const { result, actions } = replaySimulation(
      { ...base, deck: heldDeck },
      {
        playerHealth: 1,
        deathsDoorUsed: true,
        currentEnemy: { ...battle.defaultBattleState().currentEnemy, abilityIds: ["slash", "stab", "bash"] },
      },
    );
    expect(result.outcome).toBe("loss");
    expect(result.combatGoldEarned).toBe(1);
    expect(
      actions
        .filter((action) => action.kind === "end")
        .flatMap((action) => action.frames)
        .every((frame) => frame.companion === null),
    ).toBe(true);
  });
});
