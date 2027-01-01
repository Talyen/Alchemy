import { capitalizeWord } from "@/lib/utils";
import type { BattleCard, BattleCardEffect, CompanionDefinition, KeywordDefinition, KeywordId } from "./types";
import { collectKeywordsFromBattleEffects } from "./effect-metadata";
import { TALENT_TREE_KEYWORD_IDS } from "./talents/xp-keywords";
import { isDeeplyFrozenData } from "@/lib/immutable-data";

// Cache only fully frozen effect trees; copied cards remain editable. Consume
// and tags belong to the card that actually requested the keywords.
const EFFECT_KEYWORD_CACHE = new WeakMap<readonly BattleCardEffect[], readonly KeywordId[]>();
const CARD_KEYWORD_CACHE = new WeakMap<BattleCard, readonly KeywordId[]>();

function cachedEffectKeywords(effects: readonly BattleCardEffect[]): readonly KeywordId[] {
  const cached = EFFECT_KEYWORD_CACHE.get(effects);
  if (cached) return cached;
  const result = Object.freeze(collectKeywordsFromBattleEffects(effects));
  if (isDeeplyFrozenData(effects)) EFFECT_KEYWORD_CACHE.set(effects, result);
  return result;
}

function mergeCardKeywords(card: BattleCard, base: readonly KeywordId[]): KeywordId[] {
  if (!card.consume && !card.tags?.length) return [...base];
  if (card.consume && !card.tags?.length) return base.includes("consume") ? [...base] : [...base, "consume"];
  if (card.tags?.length === 1) {
    const tag = card.tags[0]!;
    const keywords = [...base];
    if (card.consume && !base.includes("consume")) keywords.push("consume");
    if (!keywords.includes(tag)) keywords.push(tag);
    return keywords;
  }
  const keywords = new Set(base);
  if (card.consume) keywords.add("consume");
  for (const tag of card.tags ?? []) keywords.add(tag);
  return [...keywords];
}

export function getCardKeywords(card: BattleCard): KeywordId[] {
  const cached = CARD_KEYWORD_CACHE.get(card);
  return cached ? [...cached] : mergeCardKeywords(card, cachedEffectKeywords(card.effects));
}

/** Internal read-only view for consumers that do not retain or mutate keywords. */
export function getCardKeywordView(card: BattleCard): readonly KeywordId[] {
  const cached = CARD_KEYWORD_CACHE.get(card);
  if (cached) return cached;
  const base = cachedEffectKeywords(card.effects);
  if (
    (!card.consume || base.includes("consume")) &&
    (!card.tags?.length || card.tags.every((tag) => base.includes(tag)))
  )
    return base;
  const merged = mergeCardKeywords(card, base);
  if (isDeeplyFrozenData(card)) {
    Object.freeze(merged);
    CARD_KEYWORD_CACHE.set(card, merged);
  }
  return merged;
}

/** Predicate callers can use the immutable cache without copying its array. */
export function cardHasKeyword(card: BattleCard, keyword: string): boolean {
  return (
    (keyword === "consume" && !!card.consume) ||
    (card.tags?.includes(keyword as KeywordId) ?? false) ||
    cachedEffectKeywords(card.effects).includes(keyword as KeywordId)
  );
}

/** Read-only view for consumers that do not retain or mutate keywords. */
export function getCompanionKeywordView(companion: CompanionDefinition): readonly KeywordId[] {
  return cachedEffectKeywords(companion.turnStartEffects);
}

export function getCompanionKeywords(companion: CompanionDefinition): KeywordId[] {
  return [...getCompanionKeywordView(companion)];
}

function keyword(
  description: string,
  [colorClass, borderClass]: [text: string, border: string],
  [light, dark]: [light: string, dark: string],
  pillBgClass?: string,
) {
  return {
    description,
    colorClass,
    borderClass,
    shineColors: [light, dark, light],
    ...(pillBgClass && { pillBgClass }),
  };
}

const keywordRows = {
  physical: keyword("Physical damage type", ["text-slate-300", "border-slate-300"], ["#cbd5e1", "#64748b"]),
  health: keyword("Health keeps you alive", ["text-red-400", "border-red-400"], ["#f87171", "#b91c1c"]),
  mana: keyword("Mana is used to play cards", ["text-sky-400", "border-sky-400"], ["#38bdf8", "#0284c7"]),
  block: keyword(
    "Block absorbs damage before Health. Halves each turn.",
    ["text-sky-300", "border-sky-300"],
    ["#7dd3fc", "#0ea5e9"],
  ),
  dodge: keyword(
    "Both sides have a base 5% chance to avoid each attack damage packet before Block and Armor, preventing its damage and status effects; hero Dodge is capped at 75%; damage over time, status-only effects, and triggered damage cannot be Dodged",
    ["text-lime-300", "border-lime-300"],
    ["#bef264", "#65a30d"],
  ),
  armor: keyword(
    "Armor reduces incoming Physical and Stun damage by 1 per stack. Lose 1 Armor when damaged.",
    ["text-gray-400", "border-gray-400"],
    ["#9ca3af", "#4b5563"],
  ),
  forge: keyword(
    "Forge adds 1 Physical and Stun damage per stack.",
    ["text-orange-300", "border-orange-300"],
    ["#fdba74", "#ea580c"],
  ),
  burn: keyword(
    "Burn deals damage, then halves. Yours ticks as you pass to the enemy. The enemy's ticks at turn start.",
    ["text-orange-400", "border-orange-400"],
    ["#fb923c", "#ea580c"],
  ),
  freeze: keyword(
    "Freeze builds toward Frozen, which skips a turn. Normally triggers at half the hero's maximum Health or the enemy's Health before the hit.",
    ["text-cyan-300", "border-cyan-300"],
    ["#67e8f9", "#06b6d4"],
  ),
  holy: keyword("Holy damage type", ["text-amber-200", "border-amber-200"], ["#fde68a", "#d97706"]),
  poison: keyword(
    "Poison deals damage, then loses 20% of its stacks (at least 1). Yours ticks as you pass to the enemy. The enemy's ticks at turn start.",
    ["text-green-600", "border-green-600"],
    ["#16a34a", "#166534"],
  ),
  bleed: keyword(
    "Bleed deals extra damage once, then clears. Yours ticks as you pass to the enemy. The enemy's ticks at turn start.",
    ["text-red-500", "border-red-500"],
    ["#ef4444", "#991b1b"],
  ),
  stun: keyword(
    "Stun builds toward Stunned, which skips a turn. Normally triggers at half the hero's maximum Health or the enemy's Health before the hit.",
    ["text-amber-300", "border-amber-300"],
    ["#fcd34d", "#d97706"],
  ),
  nature: keyword("Nature damage type", ["text-emerald-600", "border-emerald-600"], ["#059669", "#064e3b"]),
  archery: keyword(
    "Archery cards use ranged attacks with varied damage types",
    ["text-lime-600", "border-lime-600"],
    ["#65a30d", "#3f6212"],
  ),
  companion: keyword(
    "Summon an allied creature; summon cards leave the battle after playing",
    ["text-[#c98a4b]", "border-[#c98a4b]"],
    ["#c98a4b", "#78350f"],
  ),
  leech: keyword(
    "Leech restores half the damage dealt as Health",
    ["text-[#e0457b]", "border-[#e0457b]"],
    ["#e0457b", "#9f1239"],
  ),
  wish: keyword(
    "Choose a card from a Wish offer, normally three choices; chosen cards are queued when your hand is full",
    ["text-fuchsia-300", "border-fuchsia-300"],
    ["#f0abfc", "#c026d3"],
  ),
  consume: keyword(
    "Consumed cards are removed from your deck for the remainder of the battle",
    ["text-violet-400", "border-violet-400"],
    ["#a78bfa", "#6d28d9"],
  ),
  gold: keyword(
    "Gold is exchanged for goods and services",
    ["text-yellow-300", "border-yellow-300"],
    ["#fde047", "#ca8a04"],
    "bg-yellow-300/15",
  ),
  thorns: keyword(
    "Thorns are consumed when hit, dealing Nature damage to the attacker.",
    ["text-emerald-600", "border-emerald-600"],
    ["#059669", "#064e3b"],
  ),
} satisfies Record<KeywordId, Omit<KeywordDefinition, "id" | "label">>;

export const keywordDefinitions = Object.fromEntries(
  Object.entries(keywordRows).map(([id, row]) => [id, { id, label: capitalizeWord(id), ...row }]),
) as Record<KeywordId, KeywordDefinition>;

/** Keywords that earn in-run Talent XP; tree-less keywords stay out of the XP and Health math. */
export function filterKeywordsForTalentXP(keywords: readonly KeywordId[]): KeywordId[] {
  return keywords.filter((keyword) => TALENT_TREE_KEYWORD_IDS.has(keyword));
}
