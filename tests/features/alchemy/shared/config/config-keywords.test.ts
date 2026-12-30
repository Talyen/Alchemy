import { expect, it, vi } from "vitest";
import { keywordDefinitions } from "@/lib/game-data";
import { extractKeywordIds, keywordPattern } from "@/lib/keyword-text";

it("keyword extraction cache reuses parsing without letting a caller change keyword order or membership", () => {
  const text = "Keyword cache ownership: Frozen, Mana Crystal, Freeze, Bleeding.";
  using matchAll = vi.spyOn(keywordPattern, Symbol.matchAll);

  const first = extractKeywordIds(text);
  expect(first).toEqual(["freeze", "mana", "bleed"]);
  first.reverse();
  first.push("burn");
  expect(extractKeywordIds(text)).toEqual(["freeze", "mana", "bleed"]);
  expect(matchAll).toHaveBeenCalledOnce();
});

it("keywordAliases recognizes every keyword label without classifying Phoenix Feather as a keyword", () => {
  for (const definition of Object.values(keywordDefinitions)) {
    expect(extractKeywordIds(definition.label)).toEqual([definition.id]);
  }
  expect(extractKeywordIds("Phoenix Feather")).toEqual([]);
});

it("recognizes inflections and phrases in first occurrence order without matching word fragments", () => {
  expect(
    extractKeywordIds(
      "Dodged and Dodging; dodgeball dodger; physical STUN Block; Mana Crystal, Mana; Burning Poisoned; Consumed unconsumed",
    ),
  ).toEqual(["dodge", "physical", "stun", "block", "mana", "burn", "poison", "consume"]);
  expect(extractKeywordIds("dodgeball dodger unconsumed")).toEqual([]);
});

it.each([
  ["Holy damage steals 1 Gold when it Stuns an enemy", ["holy", "gold", "stun"]],
  ["Freezing or Stunning an enemy causes your next attack to Critically Hit", ["freeze", "stun"]],
  ["Consuming a Burn card can grant Forge", ["consume", "burn", "forge"]],
  ["Blocking an attack makes the next Physical card free", ["block", "physical"]],
  ["Cannot be Leeched.", ["leech"]],
])("recognizes the keyword forms used in %s", (text, expected) => {
  expect(extractKeywordIds(text)).toEqual(expected);
});
