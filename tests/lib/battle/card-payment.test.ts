import { afterEach, describe, expect, it, vi } from "vitest";
import { canPlayCard, playBattleCardResolved } from "@/lib/battle/card-play";
import { computeCardPayment } from "@/lib/battle/card-cost-rules";
import * as cardCostRules from "@/lib/battle/card-cost-rules";
import { cardById } from "@/lib/game-data";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle, patchBattleState, makeTestCard } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";

describe("card payment", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reuses immutable hand previews while separating cards and post-defeat permission", () => {
    const payment = vi.spyOn(cardCostRules, "computeCardPayment");
    const card = makeTestCard({ cost: 1, effects: [] });
    const expensive = makeTestCard({ cost: 3, effects: [] });
    const state = patchBattleState({ mana: 1, hand: [card, expensive] });
    expect(canPlayCard(state, card, 0)).toBe(true);
    expect(canPlayCard(state, card, 0, { allowAfterEnemyDefeat: false })).toBe(true);
    expect(canPlayCard(state, expensive, 1)).toBe(false);
    expect(canPlayCard(state, expensive, 1)).toBe(false);
    expect(payment).toHaveBeenCalledTimes(2);

    // Replacement snapshots recompute even when the hand is unchanged.
    const depleted = { ...state, mana: 0 };
    expect(canPlayCard(depleted, card, 0)).toBe(false);
    const defeated = { ...state, enemyHealth: 0 };
    expect(canPlayCard(defeated, card, 0)).toBe(false);
    expect(canPlayCard(defeated, card, 0, { allowAfterEnemyDefeat: true })).toBe(true);
    expect(canPlayCard(defeated, card, 0)).toBe(false);
    expect(canPlayCard(defeated, card, 0, { allowAfterEnemyDefeat: true })).toBe(true);

    // Wrappers cannot reuse a hand card's preview, and committed play still
    // owns fresh payment data after a successful preview.
    expect(canPlayCard(state, { ...card, cost: -1 }, 0)).toBe(false);
    payment.mockClear();
    expect(playBattleCardResolved(state, card.id, 0).state.mana).toBe(0);
    expect(payment).toHaveBeenCalledOnce();
  });

  it.each([
    { cost: 0, mana: 0, manaCost: 0, block: 0, blockCost: 0, affordable: true },
    { cost: 0, mana: 1, manaCost: 0, block: 0, blockCost: 0, affordable: true },
    { cost: 3, mana: 3, manaCost: 3, block: 6, blockCost: 0, affordable: true },
    { cost: 3, mana: 4, manaCost: 3, block: 6, blockCost: 0, affordable: true },
    { cost: 3, mana: 1, manaCost: 1, block: 6, blockCost: 6, affordable: true },
    { cost: 3, mana: 1, manaCost: 1, block: 5, blockCost: 6, affordable: false },
  ])("pays cost $cost with $mana Mana and $block Block", ({ cost, mana, manaCost, block, blockCost, affordable }) => {
    const rng = vi.fn(() => 0.99);
    const card = makeTestCard({ cost, tags: ["freeze"], effects: [] });
    const state = patchBattleState({
      mana,
      hand: [card],
      playerStatuses: { block },
      gearEffects: { blockPaysFreezeMana: 1 },
      rng,
    });
    const before = structuredClone({ ...state, rng: undefined });
    expect(computeCardPayment(state, card)).toMatchObject({ effectiveCost: cost, manaCost, blockCost, affordable });
    expect(canPlayCard(state, card, 0)).toBe(affordable);
    expect(canPlayCard(state, card, 0)).toBe(affordable);
    expect({ ...state, rng: undefined }).toEqual(before);
    const result = playBattleCardResolved(state, card.id, 0);
    if (affordable) {
      expect(result.state.mana).toBe(mana - manaCost);
      expect(result.state.playerStatuses.block).toBe(block - blockCost);
    } else {
      expect(result.state).toBe(state);
      expect(result.combatTexts).toEqual([]);
    }
    expect({ ...state, rng: undefined }).toEqual(before);
    expect(rng).not.toHaveBeenCalled();
  });

  it("preserves overlapping talent, armed, gear, and encounter discount priorities", () => {
    const card = makeTestCard({
      cost: 3,
      tags: ["archery", "holy", "burn", "freeze"],
      effects: [cardEffect.damage("holy", 1), cardEffect.damage("physical", 1)],
    });
    const state = regressionBattle({
      mana: 0,
      hand: [card],
      talentEffects: { firstBurnCardFree: true },
      flags: { nextArcheryCardFree: true },
      gearEffects: { blockReadiesFreePhysical: 1 },
      uniqueGear: { knightsAnswerReady: true },
      encounterBenefits: ["quickdraw"],
    });
    const payment = computeCardPayment(state, card);
    expect(payment.effectiveCost).toBe(0);
    expect(payment.consumedFlags).toEqual(new Set(["firstBurnCardFreeUsed", "encounterArcheryUsed"]));
    expect(payment.disarmedFlags.size).toBe(0);
    expect(payment.uniqueDiscounts).toEqual({});
    expect(canPlayCard(state, card, 0)).toBe(true);
    expect(canPlayCard(state, card, 0)).toBe(true);
    expect(state.flags.firstBurnCardFreeUsed).toBe(false);
    const result = playBattleCardResolved(state, card.id, 0).state;
    expect(result.flags).toMatchObject({
      firstBurnCardFreeUsed: true,
      nextArcheryCardFree: true,
      encounterArcheryUsed: true,
    });
    expectBattleState(result, { uniqueGear: { knightsAnswerReady: true }, mana: 0 });
  });

  it("preserves free-card perks and the armed discount when playing a saved zero-cost card", () => {
    const free = makeTestCard({ id: "saved-free", cost: 0, tags: ["archery", "burn"], effects: [] });
    const paid = makeTestCard({ id: "paid", cost: 1, tags: ["archery", "burn"], effects: [] });
    const state = patchBattleState({
      mana: 0,
      hand: [free, paid],
      talentEffects: { firstBurnCardFree: true },
      flags: { nextCardCostReduction: 1 },
    });
    const afterFree = playBattleCardResolved(state, free.id, 0).state;
    expectBattleState(afterFree, { flags: { firstBurnCardFreeUsed: false, nextCardCostReduction: 1 } });
    const afterPaid = playBattleCardResolved(afterFree, paid.id, 0).state;
    expectBattleState(afterPaid, { flags: { firstBurnCardFreeUsed: true, nextCardCostReduction: 1 } });
    expect(afterPaid.hand).toHaveLength(0);
  });

  it("does not reuse a preview after resources change", () => {
    const card = makeTestCard({ cost: 2, effects: [] });
    const state = patchBattleState({ mana: 2, hand: [card] });
    expect(canPlayCard(state, card, 0)).toBe(true);
    const depleted = { ...state, mana: 1 };
    expect(playBattleCardResolved(depleted, card.id, 0)).toEqual({ state: depleted, combatTexts: [] });
  });

  it("rejects controlled plays without spending free-card opportunities or RNG", () => {
    const rng = vi.fn(() => 0.99);
    const card = makeTestCard({ cost: 2, tags: ["archery", "burn"], effects: [] });
    const state = patchBattleState({
      hand: [card],
      flags: { nextArcheryCardFree: true },
      encounterBenefits: ["quickdraw"],
      playerCC: { stunSkipTurns: 1 },
      rng,
    });
    expect(canPlayCard(state, card, 0)).toBe(false);
    const result = playBattleCardResolved(state, card.id, 0);
    expect(result.state).toBe(state);
    expect(result.combatTexts).toEqual([]);
    expectBattleState(state, { flags: { nextArcheryCardFree: true, encounterArcheryUsed: false } });
    expect(rng).not.toHaveBeenCalled();
  });

  it("allows Astral Arrow to use Winter's Block payment for its Freeze damage pool", () => {
    const card = cardById["astral-arrow"];
    if (!card) throw new Error("Missing card astral-arrow");
    const state = patchBattleState({
      mana: 0,
      playerStatuses: { block: 100 },
      gearEffects: { blockPaysFreezeMana: 1 },
    });
    expect(computeCardPayment(state, card)).toMatchObject({ affordable: true });
  });
});

it("spends Quickdraw on the first Archery card when Homestead waives its remaining cost", () => {
  const card = makeTestCard({ cost: 2, tags: ["archery"] });
  const state = patchBattleState({
    mana: 2,
    hand: [card],
    encounterBenefits: ["quickdraw"],
    talentEffects: { homesteadFreeManaChance: 100 },
    rng: () => 0,
  });
  const result = playBattleCardResolved(state, card.id, 0).state;
  expectBattleState(result, { mana: 2, flags: { encounterArcheryUsed: true } });
  expect(computeCardPayment(result, card).effectiveCost).toBe(2);
});
