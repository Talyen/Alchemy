import { hydrateCard } from "@/lib/game-data/cards/hydrate-card";
import { describe, expect, it } from "vitest";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { applyWishEffect, upgradeWishCard } from "@/lib/battle/wish";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { BattleCardSchema } from "@/lib/validation/save-schemas/battle-card-schemas";
import { validateCardDescriptionParity } from "@/lib/content-validation/card-parity";
import { applyNumericCorruption, getEditableCorruptionTargets } from "@/lib/corruption/numeric";
import { regressionBattle, type BattleStatePatch } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { playerHealth, enemyHealth, manaPool } from "../../fixtures/battle-resources";

function battle(patch: BattleStatePatch = {}) {
  return regressionBattle({ ...enemyHealth(200), ...playerHealth(5, 40), ...manaPool(3), ...patch });
}

function play(state: ReturnType<typeof battle>, id: string) {
  const card = cardById[id]!;
  return playBattleCardResolved({ ...state, hand: [...state.hand, card] }, id, state.hand.length).state;
}

function resume(state: ReturnType<typeof battle>) {
  return { ...PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(state))), rng: () => 0.99 };
}

describe("one-Mana card tradeoffs", () => {
  it("Prayer costs one Mana, repeats its effects when doubled, and Consumes only once", () => {
    const initial = battle({
      talentEffects: {
        ...computeTalentEffects({ consume: ["consume-last-supper", "consume-second-helping"] }),
        forgeOnConsumeChance: 100,
        drawOnConsumeChance: 100,
      },
      deck: [cardById.slash!, cardById.slash!],
      flags: { playNextCardTwice: true },
    });
    const next = play(initial, "prayer");
    expectBattleState(next, { mana: 2, playerHealth: 11 });
    expect(next.exhausted.filter((card) => card.id === "prayer")).toHaveLength(1);
    expect(next.playerStatuses.forge).toBe(1);
    expect(next.hand).toHaveLength(1);
    expect(next.wishOptions).not.toBeNull();
    expect(next.wishQueue).toHaveLength(1);
  });

  it("Stargaze resolves its Wish immediately without scheduling a turn-start effect", () => {
    const initial = battle({
      talentEffects: computeTalentEffects({ wish: ["wish-mana", "wish-health"], gold: ["gold-on-wish"] }),
    });
    const played = play(initial, "stargaze");
    expectBattleState(played, { mana: 3, enemyHealth: 199 });
    expect(played.wishOptions).toHaveLength(3);
    expect(played.gold).toBe(0);
    expect(played.pendingTurnStartEffects).toHaveLength(0);
    expect(played.wishQueue).toHaveLength(0);
  });

  it("Burning Wish and Wishfire create normal Burn buildup without spending a reserved critical hit", () => {
    const initial = battle({
      talentEffects: { burnOnWish: 2 },
      enemyMitigation: { armor: 3 },
      flags: { nextHitCrit: true },
    });
    const burned = applyWishEffect(initial, cardById.wish!, 1, []);
    expectBattleState(burned, {
      enemyHealth: 198,
      enemyStatuses: { burn: 2 },
      enemyMitigation: { armor: 2 },
      flags: { nextHitCrit: true },
    });
    const gear = applyWishEffect(
      battle({ gearEffects: { burnOnWish: 2 }, enemyStatuses: { burn: 1 }, flags: { nextHitCrit: true } }),
      cardById.wish!,
      1,
      [],
    );
    expectBattleState(gear, { enemyHealth: 198, enemyStatuses: { burn: 3 }, flags: { nextHitCrit: true } });
  });

  it("Bread restores Health immediately and does not queue future healing", () => {
    const eaten = play(battle(), "bread");
    expect(eaten.playerHealth).toBe(11);
    expect(eaten.exhausted).toContainEqual(expect.objectContaining({ id: "bread" }));
    const first = advanceToPlayerTurn(resume(eaten));
    expect(first.playerHealth).toBe(11);
    expect(first.pendingTurnStartEffects).toHaveLength(0);
    const second = advanceToPlayerTurn(first);
    expect(second.playerHealth).toBe(11);
    expect(second.pendingTurnStartEffects).toHaveLength(0);
  });

  it("Ray of Frost deals both Freeze hits immediately while Venom Arrow resolves one random-type hit", () => {
    const ray = play(battle(), "ray-of-frost");
    expectBattleState(ray, { enemyHealth: 198, enemyStatuses: { freeze: 2 } });
    expect(ray.pendingTurnStartEffects).toHaveLength(0);
    expect(advanceToPlayerTurn(ray).enemyHealth).toBe(198);
    const shot = play(battle(), "venom-arrow");
    expectBattleState(shot, { enemyHealth: 198, enemyStatuses: { poison: 0 } });
    const delayed = advanceToPlayerTurn(shot);
    expectBattleState(delayed, { enemyHealth: 198, enemyStatuses: { poison: 0 } });
  });

  it("Powerful Wish upgrades repeated immediate effects and implicit single-card draws", () => {
    const ray = upgradeWishCard(cardById["ray-of-frost"]!);
    expect(ray.effects).toEqual([
      { kind: "damage", damageType: "freeze", amount: 2 },
      { kind: "damage", damageType: "freeze", amount: 2 },
    ]);
    expect(ray.descriptionLines).toEqual(["Deal 2 Freeze damage twice"]);
    const bread = upgradeWishCard(cardById["bread"]!);
    expect(bread.effects).toEqual([{ kind: "heal", amount: 7 }]);
    const stargaze = upgradeWishCard(cardById["stargaze"]!);
    expect(stargaze.effects).toEqual([
      { kind: "damage", damageType: "freeze", amount: 2 },
      { kind: "wish", amount: 2 },
    ]);
    const berries = upgradeWishCard(cardById["mana-berries"]!);
    expect(berries.descriptionLines).toContain("Draw 2 cards");
    for (const card of [ray, bread, stargaze, berries]) expect(validateCardDescriptionParity(card)).toEqual([]);
    expect(cardById.bread!.effects[0]).toMatchObject({ amount: 6 });
  });

  it.each(["ray-of-frost", "bread", "stargaze", "mana-berries"])(
    "corruption keeps %s descriptions paired with its own effect amounts",
    (id) => {
      const card = cardById[id]!;
      for (const target of getEditableCorruptionTargets(card)) {
        const next = applyNumericCorruption(card, target, 1);
        expect(next).not.toBe(card);
        expect(validateCardDescriptionParity(next)).toEqual([]);
        expect(next.cost).toBe(1);
      }
    },
  );

  it("preserves reusable Prayer without bindings and modified Ray of Frost content as complete saved units", () => {
    const { description: _description, ...prayer } = cardById.prayer!;
    const oldPrayer = {
      ...prayer,
      consume: false,
      descriptionLines: ["Wish 1", "Restore 3 Health"],
      uid: 42,
    };
    const restored = hydrateCard(BattleCardSchema.parse(oldPrayer));
    expect(restored.consume).toBe(false);
    expect(restored.uid).toBe(42);
    expect(restored.descriptionLines).toEqual(oldPrayer.descriptionLines);
    const card = cardById["ray-of-frost"]!;
    const modified = applyNumericCorruption(card, getEditableCorruptionTargets(card)[0]!, 2);
    const saved = hydrateCard(BattleCardSchema.parse(JSON.parse(JSON.stringify(modified))));
    expect(saved.effects).toEqual(modified.effects);
    expect(saved.descriptionLines).toEqual(modified.descriptionLines);
    expect(saved.corrupted).toBe(true);
  });
});
