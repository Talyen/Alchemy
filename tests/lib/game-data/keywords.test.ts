import { isDeeplyFrozenData } from "@/lib/immutable-data";
import { expect, it } from "vitest";
import { cardLibrary, companionLibrary, type KeywordId } from "@/lib/game-data";
import {
  cardHasKeyword,
  filterKeywordsForTalentXP,
  getCardKeywords,
  getCardKeywordView,
  getCompanionKeywords,
  getCompanionKeywordView,
} from "@/lib/game-data/keywords";
import { makeEffectCard, makeTestCard } from "../../fixtures/cards";

it("keeps only keywords with a shipped Talent tree eligible for Talent XP", () => {
  const keywords = ["burn", "constructor", "__proto__", "toString", "health", "thorns"] as KeywordId[];
  expect(filterKeywordsForTalentXP(keywords)).toEqual(["burn", "health"]);
});

it("keeps card-specific keywords separate and refreshes them when effects are replaced", () => {
  const card = makeEffectCard({ kind: "heal", amount: 3 });
  const variant = makeTestCard({ ...card, consume: true, tags: ["archery"] });
  expect(getCardKeywords(card)).toEqual(["health"]);
  expect(getCardKeywordView(card)).toEqual(getCardKeywords(card));
  expect(getCardKeywords(variant)).toEqual(["health", "consume", "archery"]);
  expect(getCardKeywordView(variant)).toEqual(getCardKeywords(variant));
  expect(cardHasKeyword(card, "health")).toBe(true);
  expect(cardHasKeyword(card, "consume")).toBe(false);
  expect(cardHasKeyword(variant, "consume")).toBe(true);
  expect(cardHasKeyword(variant, "archery")).toBe(true);
  expect(getCardKeywords(card)).toEqual(["health"]);
  card.effects = [{ kind: "damage", damageType: "burn", amount: 3 }];
  expect(getCardKeywords(card)).toEqual(["burn"]);
  expect(getCardKeywords(variant)).toEqual(["health", "consume", "archery"]);
  expect(cardHasKeyword(card, "health")).toBe(false);
  expect(cardHasKeyword(card, "burn")).toBe(true);
  variant.consume = false;
  variant.tags = [];
  expect(cardHasKeyword(variant, "consume")).toBe(false);
  expect(cardHasKeyword(variant, "archery")).toBe(false);
  expect(cardHasKeyword(variant, "health")).toBe(true);
});

it("keeps returned keywords independent of shared card and Companion caches", () => {
  const effects = [{ kind: "heal", amount: 3 }] as const;
  const card = makeEffectCard(...effects);
  const variant = { ...card, cost: 0 };
  const companion = { ...Object.values(companionLibrary)[0]!, turnStartEffects: card.effects };

  getCardKeywords(card).splice(0, 1, "burn");
  expect(getCardKeywords(variant)).toEqual(["health"]);
  getCompanionKeywords(companion).push("gold");
  expect(getCompanionKeywords(companion)).toEqual(["health"]);
  expect(getCompanionKeywordView(companion)).toEqual(["health"]);
  expect(getCardKeywords(card)).toEqual(["health"]);
});

it.each([
  ["gamblers-shot", ["stun", "physical", "bleed", "archery"]],
  ["roll-the-dice", ["consume"]],
  ["astral-arrow", ["freeze", "burn", "holy", "consume", "archery"]],
  ["burning-blade", ["burn", "forge"]],
  ["thorn-whip", ["nature", "thorns"]],
  ["crystal-bulwark", ["block", "mana", "armor"]],
  ["mana-shield", ["block", "mana"]],
])("keeps %s eligible for all of its keyword rewards", (id, expected) => {
  const card = cardLibrary.find((entry) => entry.id === id);
  expect(card).toBeDefined();
  expect(getCardKeywords(card!)).toEqual(expect.arrayContaining(expected));
});

it("keeps nested effect keywords in order for rewards and XP, including both chance branches", () => {
  const card = makeTestCard({
    consume: true,
    tags: ["archery"],
    effects: [
      {
        kind: "chance",
        probability: 0.5,
        successEffects: [
          {
            kind: "repeat-over-turns",
            remainingTurns: 2,
            effects: [
              { kind: "damage", damageType: "bleed", amount: 3, lifesteal: true },
              { kind: "heal", amount: 2 },
            ],
          },
        ],
        failureEffects: [
          { kind: "player-status", status: "block", amount: 2 },
          { kind: "player-status", status: "haste", amount: 1 },
          { kind: "restore-mana", amount: 1 },
        ],
      },
    ],
  });
  expect(getCardKeywords(card)).toEqual(["bleed", "leech", "health", "block", "mana", "consume", "archery"]);
});

it("preserves keyword order and detached results for single and repeated tags", () => {
  const card = makeTestCard({ effects: [{ kind: "heal", amount: 1 }], tags: ["health"] });
  const baseView = getCardKeywordView(card);
  expect(baseView).toEqual(["health"]);
  expect(getCardKeywordView(card)).toEqual(baseView);
  const detached = getCardKeywords(card);
  detached.push("burn");
  expect(getCardKeywordView(card)).toEqual(["health"]);
  card.consume = true;
  expect(getCardKeywords(card)).toEqual(["health", "consume"]);
  card.tags = ["consume"];
  expect(getCardKeywords(card)).toEqual(["health", "consume"]);
  card.tags = ["archery", "archery"];
  expect(getCardKeywordView(card)).toEqual(["health", "consume", "archery"]);
});

it("does not treat symbol-keyed mutable data or accessors as deeply frozen", () => {
  const key = Symbol("nested");
  const child = { value: 1 };
  const container = Object.freeze({ [key]: child });
  expect(isDeeplyFrozenData(container)).toBe(false);
  Object.freeze(child);
  expect(isDeeplyFrozenData(container)).toBe(true);
  const accessor = Object.freeze({
    get [key]() {
      return 1;
    },
  });
  expect(isDeeplyFrozenData(accessor)).toBe(false);
});
