import { makeTestCard } from "../fixtures/cards";
import { describe, expect, it } from "vitest";
import { cardById, type BattleCard } from "@/lib/game-data";
import { createStrategyScorer } from "@/app/playthrough/archetype-policy";
import { scoreStarterDraftCard } from "@/app/playthrough/draft-policy";

function card(id: string, tags: BattleCard["tags"]): BattleCard {
  return makeTestCard({ id, title: id, descriptionLines: [], tags });
}

describe("adaptive archetype policy", () => {
  it("uses current deck synergy as Wildcard's fallback signal", () => {
    const poison = card("poison", ["poison"]);
    const burn = card("burn", ["burn"]);

    const scorer = createStrategyScorer("archetype", "wildcard", [poison]);
    expect(scorer.card(poison)).toBeGreaterThan(scorer.card(burn));
  });

  it("uses immediate utility while Wildcard has no established deck profile", () => {
    const lowUtility = card("low-utility", []);
    const directDamage = card("direct-damage", []);
    directDamage.effects = [{ kind: "damage", damageType: "physical", amount: 10 }];

    const scorer = createStrategyScorer("archetype", "wildcard", []);
    expect(scorer.card(directDamage)).toBeGreaterThan(scorer.card(lowUtility));
  });

  it("avoids exhausting a blank-slate deck with consumables", () => {
    const reusable = card("reusable", []);
    const consumable = card("consumable", []);
    consumable.consume = true;

    const scorer = createStrategyScorer("archetype", "wildcard", []);
    expect(scorer.card(reusable)).toBeGreaterThan(scorer.card(consumable));
  });

  it("preserves hero affinity while adding deck-conditioned scoring", () => {
    const block = card("block", ["block"]);
    const burn = card("burn", ["burn"]);

    const scorer = createStrategyScorer("archetype", "knight", []);
    expect(scorer.card(block)).toBeGreaterThan(scorer.card(burn));
    expect(createStrategyScorer("minimalist", "knight", [burn]).card(block)).toBe(1);
    expect(scorer.keyword("block")).toBeGreaterThan(scorer.keyword("burn"));
  });
});

describe("Wildcard starter deck roles", () => {
  it("fills the first Companion and defensive roles before piling on additional attacks", () => {
    const attacks = [cardById.slash!, cardById["venom-arrow"]!];
    const wolf = cardById["wolf-companion"]!;
    const fangs = cardById.fangs!;
    expect(scoreStarterDraftCard("archetype", "wildcard", wolf, attacks)).toBeGreaterThan(
      scoreStarterDraftCard("archetype", "wildcard", fangs, attacks),
    );
    const deck = [...attacks, wolf];
    expect(scoreStarterDraftCard("archetype", "wildcard", cardById.block!, deck)).toBeGreaterThan(
      scoreStarterDraftCard("archetype", "wildcard", fangs, deck),
    );
  });

  it("takes repeatable attacks over another summon in the recorded Companion-heavy draft", () => {
    const deck = [cardById["wolf-companion"]!, cardById["pack-tactics"]!];
    const offers = [cardById["fox-companion"]!, cardById["venom-arrow"]!, cardById["gamblers-shot"]!];
    const before = JSON.stringify({ deck, offers });
    const legacy = offers.map(createStrategyScorer("archetype", "wildcard", deck).card);
    expect(legacy[0]).toBeGreaterThan(Math.max(legacy[1]!, legacy[2]!));
    const scores = offers.map((entry) => scoreStarterDraftCard("archetype", "wildcard", entry, deck));
    expect(scores[1]).toBeGreaterThan(scores[0]!);
    expect(scores[2]).toBeGreaterThan(scores[0]!);
    expect(JSON.stringify({ deck, offers })).toBe(before);
  });

  it("distinguishes recurring attack utility when an offer contains only Companions", () => {
    const deck = ["wolf-companion", "pack-tactics", "fox-companion", "avatar", "pixie-companion"].map(
      (id) => cardById[id]!,
    );
    const gold = cardById["golden-retriever-companion"]!;
    const damage = cardById["phoenix-companion"]!;
    const scorer = createStrategyScorer("archetype", "wildcard", deck);
    expect(scorer.card(gold)).toBe(scorer.card(damage));
    expect(scoreStarterDraftCard("archetype", "wildcard", damage, deck)).toBeGreaterThan(
      scoreStarterDraftCard("archetype", "wildcard", gold, deck),
    );
  });

  it("preserves other heroes and the random/minimalist controls", () => {
    const deck = [cardById["wolf-companion"]!, cardById["pack-tactics"]!];
    for (const entry of [cardById["fox-companion"]!, cardById["concussive-shot"]!]) {
      for (const policy of ["random", "minimalist"] as const)
        expect(scoreStarterDraftCard(policy, "wildcard", entry, deck)).toBe(
          createStrategyScorer(policy, "wildcard", deck).card(entry),
        );
      expect(scoreStarterDraftCard("archetype", "ranger", entry, deck)).toBe(
        createStrategyScorer("archetype", "ranger", deck).card(entry),
      );
    }
  });
});
