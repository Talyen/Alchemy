import { describe, expect, it } from "vitest";
import { canPlayCard, playBattleCardResolved } from "@/lib/battle/card-play";
import { computeEffectiveCost } from "@/lib/battle/card-cost-rules";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { withBattleState, regressionBattle, patchBattleState, makeTestCard } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";

describe("first-card-free talents", () => {
  it("Flashpoint pays for only its first Burn card", () => {
    const card = { effects: [cardEffect.damage("burn", 1)] };
    const first = makeTestCard({ ...card, id: "first", cost: 2, uid: 1 });
    const second = makeTestCard({ ...card, id: "second", cost: 2, uid: 2 });
    const state = regressionBattle({ mana: 0, hand: [first, second], talentEffects: { firstBurnCardFree: true } });
    const unrelated = makeTestCard({ cost: 2, effects: [cardEffect.heal(1)] });
    expect(computeEffectiveCost(state, unrelated).effectiveCost).toBe(2);
    expect(canPlayCard(state, first, 0)).toBe(true);
    const result = playBattleCardResolved(state, first.id, 0).state;
    expectBattleState(result, { flags: { firstBurnCardFreeUsed: true }, mana: 0 });
    expect(computeEffectiveCost(result, second).effectiveCost).toBe(2);
    expect(canPlayCard(result, second, 0)).toBe(false);
    expect(playBattleCardResolved(result, second.id, 0).state).toBe(result);
    expect(state.flags.firstBurnCardFreeUsed).toBe(false);
  });

  it("spends armed Holy, Archery, then Nature opportunities one at a time", () => {
    const card = makeTestCard({ cost: 2, effects: [], tags: ["holy", "archery", "nature"] });
    let state = patchBattleState({
      flags: { nextHolyCardFree: true, nextArcheryCardFree: true, nextNatureCardFree: true },
    });
    for (const flag of ["nextHolyCardFree", "nextArcheryCardFree", "nextNatureCardFree"] as const) {
      const result = computeEffectiveCost(state, card);
      expect(result.effectiveCost).toBe(0);
      expect(result.disarmedFlags).toEqual(new Set([flag]));
      state = withBattleState(state, { flags: { [flag]: false } });
    }
    expect(computeEffectiveCost(state, card).effectiveCost).toBe(2);
  });
});
