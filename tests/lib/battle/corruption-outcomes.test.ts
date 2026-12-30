import { describe, expect, it } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { getCorruptionMutationGroups } from "@/lib/corruption/mutations";
import { cardById } from "@/lib/game-data";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeStateWithFailedRolls, makeTestCard } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { playerHealth, enemyHealth, manaPool } from "../../fixtures/battle-resources";

function corrupted(id: string, kind: string) {
  return getCorruptionMutationGroups(cardById[id]!).find((group) => group.kind === kind)!.mutations[0]!.card;
}

function play(id: string, kind: string) {
  const card = corrupted(id, kind);
  const state = makeStateWithFailedRolls({
    hand: [card],
    deck: [cardById.block!],
    ...playerHealth(15, 30),
    ...enemyHealth(100),
    ...manaPool(3),
  });
  return playBattleCardResolved(state, card.id, 0).state;
}

describe("corrupted effects in battle", () => {
  it("keeps Forge-scaled Burning Blade out of plain-damage bargains and conversions", () => {
    const card = cardById["burning-blade"]!;
    const groups = getCorruptionMutationGroups(card);
    expect(groups.map((group) => group.kind)).toEqual(["strengthen", "weaken", "secondary"]);
    const strengthened = groups.find((group) => group.kind === "strengthen")!.mutations[0]!.card;
    expect(strengthened.effects).toEqual([{ kind: "damage", damageType: "burn", amount: 2, forgeBonusPercent: 50 }]);
  });

  it("keeps Thorns-scaled Thorn Whip out of plain-damage bargains and conversions", () => {
    const groups = getCorruptionMutationGroups(cardById["thorn-whip"]!);
    expect(groups.map((group) => group.kind)).toEqual(["strengthen", "weaken", "secondary"]);
    const strengthened = groups[0]!.mutations[0]!.card;
    expect(strengthened.effects).toEqual([{ kind: "damage", damageType: "nature", amount: 3, thornsBonusPercent: 50 }]);
  });

  it("excludes secondary gifts already present inside chance and scheduled branches", () => {
    const card = makeTestCard({
      descriptionLines: ["Conditional aid"],
      effects: [
        cardEffect.chance(
          0.5,
          [cardEffect.heal(1)],
          [cardEffect.repeatOverTurns(2, [cardEffect.playerStatus("block", 1), cardEffect.damage("poison", 1)])],
        ),
      ],
    });
    const before = structuredClone(card);
    const secondary = getCorruptionMutationGroups(card).find((group) => group.kind === "secondary")!;
    expect(secondary.mutations.map(({ card }) => card.effects.at(-1))).toEqual([
      { kind: "damage", damageType: "burn", amount: 1 },
    ]);
    expect(card).toEqual(before);
  });

  it("uses stronger damage and the added Block", () => {
    expect(play("slash", "strengthen").enemyHealth).toBe(94);
    const next = play("slash", "secondary");
    expectBattleState(next, { enemyHealth: 96, playerStatuses: { block: 2 } });
  });

  it("pays Health for increased Block", () => {
    const next = play("block", "bargain");
    expectBattleState(next, { playerHealth: 13, playerStatuses: { block: 10 } });
  });

  it("draws a card and refunds Mana through the existing effect handlers", () => {
    const draw = play("slash", "draw");
    expect(draw.hand.map((card) => card.id)).toEqual(["block"]);
    expect(draw.mana).toBe(2);
    expect(play("heal", "mana").mana).toBe(3);
  });

  it("heals through added Leech", () => {
    expect(play("slash", "leech").playerHealth).toBe(17);
  });

  it("exhausts newly consumable cards and discards newly reusable ones", () => {
    const consumed = play("slash", "consume");
    expect(consumed.enemyHealth).toBe(88);
    expect(consumed.exhausted.map((card) => card.id)).toEqual(["slash"]);
    expect(consumed.discard).toEqual([]);
    const reusable = play("health-potion", "reusable");
    expect(reusable.playerHealth).toBe(23);
    expect(reusable.exhausted).toEqual([]);
    expect(reusable.discard.map((card) => card.id)).toEqual(["health-potion"]);
  });
});

it("does not offer Smite the Burn damage it already rolls", () => {
  const secondary = getCorruptionMutationGroups(cardById.smite!).find((group) => group.kind === "secondary")!;
  const gifts = secondary.mutations.map(({ card }) => card.effects.at(-1));
  expect(gifts).not.toContainEqual(expect.objectContaining({ kind: "damage", damageType: "burn" }));
  expect(gifts).toContainEqual(expect.objectContaining({ kind: "damage", damageType: "poison" }));
});
