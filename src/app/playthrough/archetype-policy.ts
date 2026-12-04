import type { CareerConfig } from "./types";
import { nominalCardValue } from "@/lib/battle";
import { characters, getCardKeywordView, type BattleCard, type CharacterId, type KeywordId } from "@/lib/game-data";

function keywordProfile(deck: readonly BattleCard[]): Map<KeywordId, number> {
  const profile = new Map<KeywordId, number>();
  for (const card of deck)
    for (const keyword of getCardKeywordView(card)) profile.set(keyword, (profile.get(keyword) ?? 0) + 1);
  return profile;
}

function heroAffinity(hero: CharacterId, keywords: readonly KeywordId[]): number {
  return keywords.reduce((count, keyword) => count + Number(characters[hero].keywords.includes(keyword)), 0);
}

function deckSynergy(profile: Map<KeywordId, number>, keywords: readonly KeywordId[]): number {
  return keywords.reduce((score, keyword) => score + (profile.get(keyword) ?? 0), 0);
}

/** One observation scores every offer against the same deck. */
export function createStrategyScorer(policy: CareerConfig["policy"], hero: CharacterId, deck: readonly BattleCard[]) {
  let profile: Map<KeywordId, number> | undefined;
  const deckProfile = () => (profile ??= keywordProfile(deck));

  return {
    card: (card: BattleCard): number => {
      const keywords = getCardKeywordView(card);
      const affinity = heroAffinity(hero, keywords);
      if (policy !== "archetype") return affinity;

      const synergy = keywords.length ? deckSynergy(deckProfile(), keywords) : 0;
      const { damage, defense } = nominalCardValue(card.effects);
      const utility = characters[hero].keywords.length ? damage * 0.05 + defense * 0.08 : damage + defense * 0.75;
      const consumePenalty = hero === "wildcard" && card.consume ? 4 : 0;
      return affinity * 4 + synergy * 1.5 + utility - consumePenalty;
    },
    keyword: (keyword: KeywordId): number => {
      const affinity = characters[hero].keywords.includes(keyword) ? 1 : 0;
      return policy === "archetype" ? affinity * 4 + (deckProfile().get(keyword) ?? 0) * 1.5 : affinity;
    },
  };
}
