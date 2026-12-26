import { describe, expect, it } from "vitest";
import { cardById, getCardKeywords } from "@/lib/game-data";
import { characters, getStartingDeck } from "@/lib/game-data/characters";

describe("starting decks", () => {
  it("gives each hero a complete playable deck covering its advertised keywords", () => {
    for (const [id, hero] of Object.entries(characters)) {
      const deck = getStartingDeck(hero.id);
      expect(deck, id).toHaveLength(id === "wildcard" ? 0 : id === "alchemist" ? 10 : 7);
      for (const card of deck) {
        expect(card, id).toEqual(cardById[card.id]);
      }
      const expectedKeywordCount = id === "wildcard" ? 0 : 3;
      expect(hero.keywords, `${id} keyword count`).toHaveLength(expectedKeywordCount);
      expect(new Set(hero.keywords).size, `${id} unique keywords`).toBe(expectedKeywordCount);
      const deckKeywords = new Set(deck.flatMap(getCardKeywords));
      expect(
        hero.keywords.filter((keyword) => !deckKeywords.has(keyword)),
        id,
      ).toEqual([]);
    }
  });

  it("isolates changes in one run from the catalog and a later run", () => {
    const before = structuredClone(characters.knight.startingDeck);
    const deck = getStartingDeck("knight");
    deck[0]!.title = "Changed title";
    deck[0]!.descriptionLines.push("Changed prose");
    deck[0]!.effects.push({ kind: "heal", amount: 99 });
    const effect = deck[0]!.effects[0]!;
    if (!("amount" in effect)) throw new Error("Expected a starting effect with an amount");
    effect.amount = 99;
    deck.pop();
    expect(characters.knight.startingDeck).toEqual(before);
    expect(getStartingDeck("knight")).toEqual(before);
  });
});
