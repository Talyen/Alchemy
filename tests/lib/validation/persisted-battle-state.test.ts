import { describe, expect, it } from "vitest";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { scaleByRoomMultiplier } from "@/lib/battle/amount-helpers";
import { canPlayCard } from "@/lib/battle";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { cardById, enemyById } from "@/lib/game-data";

describe("PersistedBattleStateSchema", () => {
  function validState(): Record<string, unknown> {
    return {
      deck: [],
      hand: [],
      discard: [],
      exhausted: [],
      mana: 4,
      maxMana: 4,
      gold: 10,
      turn: 1,
      turnPhase: "player",
      playerHealth: 30,
      playerMaxHealth: 30,
      enemyHealth: 20,
      enemyMaxHealth: 20,
      currentEnemy: { id: "skeleton" },
      playerStatuses: {},
      enemyStatuses: {},
      flags: {},
      discoveredCardIds: [],
      difficultyModifiers: [],
    };
  }

  it("accepts a valid battle state and merges defaults", () => {
    const { playerStatuses: _statuses, ...state } = validState();
    const result = PersistedBattleStateSchema.safeParse(state);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.mana).toBe(4);
    expect(result.data.turnPhase).toBe("player");
    expect(result.data.flags.divineAegisTriggered).toBe(false);
    expect(result.data.playerStatuses.block).toBe(0);
    expect(result.data.playerStatuses.armor).toBe(0);
    expect(result.data.enemyStatuses.burn).toBe(0);
    expect(result.data.pendingHandCards).toEqual([]);
  });

  it("restores a battle when queued cards are its only card pile", () => {
    const { deck: _, hand: _hand, discard: _discard, exhausted: _exhausted, ...state } = validState();
    const pendingHandCards = [{ ...cardById.slash!, uid: 42 }];
    const restored = PersistedBattleStateSchema.parse({ ...state, pendingHandCards });
    expect(restored.pendingHandCards).toEqual(pendingHandCards);
  });

  it("keeps valid cards around malformed battle pile and queued Wish entries", () => {
    const restored = PersistedBattleStateSchema.parse({
      ...validState(),
      deck: [{ id: "slash" }, { id: 42 }, { id: "block" }],
      hand: [null, { id: "slash" }],
      wishOptions: [{ id: "slash" }, null],
      wishQueue: [[{ id: "block" }, { id: 42 }], "junk", [null, { id: "slash" }]],
    });
    expect(restored.deck.map((card) => card.id)).toEqual(["slash", "block"]);
    expect(restored.hand.map((card) => card.id)).toEqual(["slash"]);
    expect(restored.wishOptions?.map((card) => card.id)).toEqual(["slash"]);
    expect(restored.wishQueue.map((queue) => queue.map((card) => card.id))).toEqual([["block"], ["slash"]]);
  });

  it("restores a recovery waiting behind a Wish from an earlier current-format save", () => {
    const restored = PersistedBattleStateSchema.parse({
      ...validState(),
      flags: { pendingDiscardChoice: true },
      wishOptions: [{ id: "slash" }],
      discard: [{ ...cardById.fireball!, uid: 30 }],
    });
    expect(restored.flags.recoveringDiscard).toBe(false);
    expect(restored.wishOptions?.map((card) => card.id)).toEqual(["slash"]);
    expect(restored.queuedDiscardChoices).toEqual([[30]]);
  });

  it("repairs negative Mana so the resumed battle remains playable across turns", () => {
    const restored = PersistedBattleStateSchema.parse({
      ...validState(),
      hand: [{ ...cardById.slash!, uid: 1, cost: 0 }],
      deck: [{ ...cardById.slash!, uid: 2, cost: 0 }],
      mana: -2,
      maxMana: -3,
    });
    expect(restored.mana).toBe(0);
    expect(restored.maxMana).toBe(1);
    expect(canPlayCard(restored, restored.hand[0]!, 0)).toBe(true);
    const nextTurn = endPlayerTurn({ ...restored, rng: () => 0.99 }).state;
    expect(nextTurn.mana).toBe(1);
    expect(nextTurn.hand.some((card, index) => canPlayCard(nextTurn, card, index))).toBe(true);
  });

  it("preserves valid Mana overflow and an empty current Mana pool", () => {
    for (const mana of [0, 7]) {
      const restored = PersistedBattleStateSchema.parse({ ...validState(), mana, maxMana: 4 });
      expect(restored.mana).toBe(mana);
      expect(restored.maxMana).toBe(4);
    }
  });

  it("drops a battle with a missing or unknown enemy", () => {
    const { currentEnemy: _, ...state } = validState();
    expect(PersistedBattleStateSchema.safeParse(state).success).toBe(false);
    expect(
      PersistedBattleStateSchema.safeParse({ ...validState(), currentEnemy: { id: "missing-enemy" } }).success,
    ).toBe(false);
  });

  it("restores a known enemy's catalog identity when saved display fields are missing", () => {
    const result = PersistedBattleStateSchema.parse({ ...validState(), currentEnemy: { id: "iron-bear" } });
    expect(result.currentEnemy).toEqual(enemyById["iron-bear"]);
  });

  it("repairs invalid last-ability history without discarding the battle", () => {
    const result = PersistedBattleStateSchema.parse({ ...validState(), lastEnemyAbilityId: "missing-card" });
    expect(result.lastEnemyAbilityId).toBeNull();
    expect(result.currentEnemy.abilityIds).toEqual(["slash", "bash", "block"]);
  });

  it("repairs mixed discovery entries and a non-boolean fight-pacing flag", () => {
    const result = PersistedBattleStateSchema.parse({
      ...validState(),
      discoveredCardIds: ["slash", 42, null, "slash"],
      appliesFightPacing: "false",
    });
    expect(result.discoveredCardIds).toEqual(["slash"]);
    expect(result.appliesFightPacing).toBe(true);
  });

  it("repairs non-array discovery and modifier lists to empty", () => {
    const result = PersistedBattleStateSchema.safeParse({
      ...validState(),
      discoveredCardIds: "none",
      difficultyModifiers: null,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.discoveredCardIds).toEqual([]);
    expect(result.data.difficultyModifiers).toEqual([]);
  });

  it("drops malformed difficulty modifiers while keeping a resumed enemy turn playable", () => {
    const damageMultiplier = { kind: "enemy-damage-multiplier", amount: 1.3 };
    const restored = PersistedBattleStateSchema.parse({
      ...validState(),
      difficultyModifiers: [
        null,
        damageMultiplier,
        { kind: "increase-enemy-damage", amount: "many" },
        { kind: "enemy-gains-forge-each-turn" },
      ],
    });
    expect(() => endPlayerTurn({ ...restored, rng: () => 0.99 })).not.toThrow();
    expect(restored.difficultyModifiers).toEqual([damageMultiplier]);
  });

  it("rejects a battle fragment with no card piles", () => {
    expect(PersistedBattleStateSchema.safeParse({ turn: 2 }).success).toBe(false);
    expect(PersistedBattleStateSchema.safeParse({ turn: 2, deck: "junk" }).success).toBe(false);
  });

  it("repairs several corrupt scalars at once without discarding the battle", () => {
    const result = PersistedBattleStateSchema.safeParse({
      ...validState(),
      deck: "junk",
      mana: "four",
      gold: -5,
      turn: 0,
      turnPhase: "idle",
      currentEnemy: { id: "skeleton" },
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.deck).toEqual([]);
    expect(result.data.mana).toBe(0);
    expect(result.data.gold).toBe(0);
    expect(result.data.turn).toBe(1);
    expect(result.data.turnPhase).toBe("player");
    expect(result.data.currentEnemy).toEqual(enemyById.skeleton);
  });

  it("repairs malformed room scaling and numeric combat records before damage calculation", () => {
    const result = PersistedBattleStateSchema.parse({
      ...validState(),
      roomScalingMultiplier: "broken",
      playerStatuses: { block: "broken", armor: 7, poison: -4 },
      enemyStatuses: { burn: Infinity, poison: 3 },
      playerCC: { stunSkipTurns: "broken", cooldown: 2 },
      enemyCC: { freezeSkipTurns: -1 },
      enemyMitigation: { block: "broken", armor: 5 },
    });
    expect(result.roomScalingMultiplier).toBe(1);
    expect(result.playerStatuses).toMatchObject({ block: 0, armor: 7, poison: 0 });
    expect(result.enemyStatuses).toMatchObject({ burn: 0, poison: 3 });
    expect(result.playerCC).toMatchObject({ stunSkipTurns: 0, cooldown: 2 });
    expect(result.enemyCC.freezeSkipTurns).toBe(0);
    expect(result.enemyMitigation).toMatchObject({ block: 0, armor: 5 });
    expect(Number.isFinite(scaleByRoomMultiplier(result, 3))).toBe(true);
  });

  it("accepts enemy turnPhase", () => {
    const state = { ...validState(), turnPhase: "enemy" };
    const result = PersistedBattleStateSchema.safeParse(state);
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.turnPhase).toBe("enemy");
  });
});
