import { REWARD_SELECTION_CONFIG, REWARD_RANDOM_CHANCE_FRACTION } from "../game-constants";
import { pickRandom, shuffle, shuffleInPlace } from "@/lib/rng";
import { getCardKeywordView } from "./keywords";
import { isCompanionSummonCard } from "./cards/card-pools";
import type { BattleCard, KeywordId } from "./types";

function buildKeywordFrequency(
  deck: readonly BattleCard[],
  seedKeywords: readonly KeywordId[],
): Record<string, number> {
  const freq: Record<string, number> = {};
  for (const keyword of seedKeywords) freq[keyword] = (freq[keyword] ?? 0) + 1;
  for (const card of deck) for (const kw of getCardKeywordView(card)) freq[kw] = (freq[kw] ?? 0) + 1;
  return freq;
}

function rankAffinityPool(
  shuffledCandidates: BattleCard[],
  deck: readonly BattleCard[],
  seedKeywords: readonly KeywordId[],
  count: number,
  companionScoreBonus: number,
): BattleCard[] {
  const deckIds = deck.length ? new Set<string>() : undefined;
  if (deckIds) for (const card of deck) deckIds.add(card.id);
  const freq = deck.length || seedKeywords.length ? buildKeywordFrequency(deck, seedKeywords) : undefined;
  const scoreCard = (card: BattleCard): number => {
    let score = 0;
    if (freq) for (const kw of getCardKeywordView(card)) score += freq[kw] ?? 0;
    if (!deckIds?.has(card.id)) score += REWARD_SELECTION_CONFIG.newCardScoreBonus;
    if (companionScoreBonus > 0 && isCompanionSummonCard(card)) score += companionScoreBonus;
    return score;
  };
  const poolSize = Math.floor(
    Math.min(count * REWARD_SELECTION_CONFIG.affinityPoolMultiplier, shuffledCandidates.length),
  );
  // Keep shuffled tie order. Only the first poolSize cards of a score can make the cut.
  const cardsByScore = new Map<number, BattleCard[]>();
  for (const card of shuffledCandidates) {
    const score = scoreCard(card);
    const tied = cardsByScore.get(score);
    if (!tied) cardsByScore.set(score, [card]);
    else if (tied.length < poolSize) tied.push(card);
  }
  shuffledCandidates.length = 0;
  for (const score of [...cardsByScore.keys()].sort((a, b) => b - a)) {
    for (const card of cardsByScore.get(score)!) {
      if (shuffledCandidates.length >= poolSize) return shuffledCandidates;
      shuffledCandidates.push(card);
    }
  }
  return shuffledCandidates;
}

function dampenCompanionCandidates(candidates: readonly BattleCard[], rng: () => number): BattleCard[] {
  return candidates.filter(
    (card) => !isCompanionSummonCard(card) || rng() < REWARD_SELECTION_CONFIG.companionOwnedKeepFraction,
  );
}

function removeChosenCard(pool: BattleCard[], id: string): void {
  // Both pools are owned by this reward selection. Compact in order so
  // weighted duplicates and seeded picks match filtering, without new arrays.
  let kept = 0;
  for (const card of pool) {
    if (card.id === id) continue;
    pool[kept++] = card;
  }
  pool.length = kept;
}

export function selectRewardCards(
  deck: BattleCard[] = [],
  allCards: readonly BattleCard[],
  count: number,
  exclude: BattleCard[] = [],
  rng: () => number,
  seedKeywords: KeywordId[] = [],
): BattleCard[] {
  if (count <= 0) return [];
  const excludedIds = exclude.length ? new Set<string>() : null;
  if (excludedIds) for (const card of exclude) excludedIds.add(card.id);
  const pool = excludedIds ? allCards.filter((card) => !excludedIds.has(card.id)) : allCards;
  if (pool.length === 0) return [];
  const hasCompanion = deck.some(isCompanionSummonCard);
  // A Companion-only Wish still offers all its choices when the deck already
  // contains summons; dampening belongs to mixed reward pools.
  const candidates = hasCompanion && !pool.every(isCompanionSummonCard) ? dampenCompanionCandidates(pool, rng) : pool;
  const effectiveCandidates = candidates.length > 0 ? candidates : pool;
  const boostCompanions = !hasCompanion;
  const companionCopies = boostCompanions ? REWARD_SELECTION_CONFIG.companionlessRandomWeight : 1;
  const weightedCandidates = companionCopies > 1 ? [...effectiveCandidates] : undefined;
  if (weightedCandidates) {
    for (let copy = 1; copy < companionCopies; copy++) {
      for (const card of effectiveCandidates) if (isCompanionSummonCard(card)) weightedCandidates.push(card);
    }
  }
  const randomPool = weightedCandidates ? shuffleInPlace(weightedCandidates, rng) : shuffle(effectiveCandidates, rng);
  const selected: BattleCard[] = [];
  // Both shuffles precede the first draw so subsequent seeded choices stay in order.
  const shuffledAffinity = shuffle(effectiveCandidates, rng);
  let affinityPool: BattleCard[] | undefined;

  for (let i = 0; i < count; i++) {
    let preferredPool = randomPool;
    if (rng() >= REWARD_RANDOM_CHANCE_FRACTION) {
      if (!affinityPool) {
        affinityPool = rankAffinityPool(
          shuffledAffinity,
          deck,
          seedKeywords,
          count,
          boostCompanions ? REWARD_SELECTION_CONFIG.companionlessScoreBonus : 0,
        );
        // Rank the full pool before removing earlier picks so lower-ranked cards cannot move into it.
        for (const prior of selected) removeChosenCard(affinityPool, prior.id);
      }
      if (affinityPool.length > 0) preferredPool = affinityPool;
    }
    const chosenCard = pickRandom(preferredPool, rng);
    if (!chosenCard) break;
    selected.push(chosenCard);
    if (selected.length >= count) break;
    if (affinityPool) removeChosenCard(affinityPool, chosenCard.id);
    removeChosenCard(randomPool, chosenCard.id);
  }

  // Ownership changes preference, not the number of promised choices.
  if (selected.length < count) {
    const selectedIds = new Set<string>();
    for (const card of selected) selectedIds.add(card.id);
    for (const card of shuffleInPlace(
      pool.filter((candidate) => !selectedIds.has(candidate.id)),
      rng,
    )) {
      if (selectedIds.has(card.id)) continue;
      selected.push(card);
      selectedIds.add(card.id);
      if (selected.length >= count) break;
    }
  }

  return selected;
}
