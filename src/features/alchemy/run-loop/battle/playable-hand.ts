import {
  canPlayCard,
  getEffectiveDamageScore,
  getImmediateDefense,
  getReadyReaction,
  hasPotentialLethalSelfCost,
  type BattleSnapshot,
  type CardPlayOptions,
  type ReactionId,
} from "@/lib/battle";
import type { BattleCard } from "@/lib/game-data";
import { HALF_DIVISOR } from "@/lib/game-constants";

import { PLAYABLE_HAND_OPTIONS } from "../../shared/config/battle-input";
export { PLAYABLE_HAND_OPTIONS };

export function handHasPlayableCard(state: BattleSnapshot, options: CardPlayOptions = PLAYABLE_HAND_OPTIONS): boolean {
  return state.hand.some((card, index) => card && canPlayCard(state, card, index, options));
}

function canAutoplayCard(state: BattleSnapshot, card: BattleCard, index: number, options: CardPlayOptions): boolean {
  return canPlayCard(state, card, index, options) && !hasPotentialLethalSelfCost(card, state);
}

export function handHasAutoplayCard(state: BattleSnapshot): boolean {
  return state.hand.some((card, index) => card && canAutoplayCard(state, card, index, PLAYABLE_HAND_OPTIONS));
}

/** A preferred card beats an ordinary card. Score only competing cards in the same tier. */
function bestAutoplayIndex(
  state: BattleSnapshot,
  cards: readonly BattleCard[],
  priorityOf: (card: BattleCard, index: number) => "preferred" | "ordinary" | undefined,
): number {
  let bestIndex = -1;
  let bestPriority: "preferred" | "ordinary" | undefined;
  let bestScore: number | undefined;
  for (let index = 0; index < cards.length; index++) {
    const card = cards[index];
    if (!card) continue;
    const priority = priorityOf(card, index);
    if (!priority || (bestPriority === "preferred" && priority === "ordinary")) continue;
    if (priority !== bestPriority) {
      bestIndex = index;
      bestPriority = priority;
      bestScore = undefined;
      continue;
    }
    bestScore ??= getEffectiveDamageScore(cards[bestIndex]!, state);
    const score = getEffectiveDamageScore(card, state);
    if (score > bestScore) {
      bestIndex = index;
      bestScore = score;
    }
  }
  return bestIndex;
}

/** At half Health or below, prefer defense. Equal scores retain hand order. */
export function findBestPlayableHandCard(
  state: BattleSnapshot,
  options: CardPlayOptions = PLAYABLE_HAND_OPTIONS,
): { card: BattleCard; index: number } | null {
  const seekDefense = state.playerHealth <= state.playerMaxHealth / HALF_DIVISOR;
  const index = bestAutoplayIndex(state, state.hand, (card, index) => {
    if (!canAutoplayCard(state, card, index, options)) return;
    return seekDefense && getImmediateDefense(card, state) > 0 ? "preferred" : "ordinary";
  });
  return index < 0 ? null : { card: state.hand[index]!, index };
}

/** Prefer safe Wish choices, retaining offer order on equal scores. */
export function findBestWishChoice(state: BattleSnapshot): BattleCard | null {
  const cards = state.wishOptions;
  if (!cards?.length) return null;
  const index = bestAutoplayIndex(state, cards, (card) =>
    hasPotentialLethalSelfCost(card, state) ? "ordinary" : "preferred",
  );
  return cards[index] ?? null;
}

export function getHandCardKey(card: BattleCard, index?: number): string {
  if (card.uid !== undefined) return `${card.id}-${card.uid}`;
  if (index !== undefined) return `${card.id}-no-uid-${index}`;
  return `${card.id}-no-uid`;
}

export type HiddenHandCardKeys = readonly string[];

export const EMPTY_HIDDEN_HAND_KEYS: HiddenHandCardKeys = Object.freeze([]);

export function canonicalizeHiddenHandCardKeys(keys: Iterable<string>): HiddenHandCardKeys {
  const unique = [...new Set(keys)];
  if (unique.length === 0) return EMPTY_HIDDEN_HAND_KEYS;
  unique.sort();
  return Object.freeze(unique);
}

export function hiddenHandKeysEqual(a: HiddenHandCardKeys, b: HiddenHandCardKeys): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function handHasHiddenCard(
  state: Pick<BattleSnapshot, "hand">,
  hiddenHandCardKeys: HiddenHandCardKeys,
): boolean {
  if (hiddenHandCardKeys.length === 0) return false;
  for (let index = 0; index < state.hand.length; index++) {
    const card = state.hand[index];
    if (!card) continue;
    if (hiddenHandCardKeys.includes(getHandCardKey(card, index))) return true;
  }
  return false;
}

export function getPlayableHandCardKeys(battleState: BattleSnapshot): Set<string> {
  const keys = new Set<string>();
  for (let index = 0; index < battleState.hand.length; index++) {
    const card = battleState.hand[index];
    if (!card) continue;
    if (canPlayCard(battleState, card, index, PLAYABLE_HAND_OPTIONS)) keys.add(getHandCardKey(card, index));
  }
  return keys;
}

/** Hand cards certain to trigger a reaction if played now. */
export function getReactionReadyHandCards(battleState: BattleSnapshot): Map<string, ReactionId> {
  const ready = new Map<string, ReactionId>();
  for (let index = 0; index < battleState.hand.length; index++) {
    const card = battleState.hand[index];
    if (!card) continue;
    const reaction = getReadyReaction(battleState, index, PLAYABLE_HAND_OPTIONS);
    if (reaction) ready.set(getHandCardKey(card, index), reaction);
  }
  return ready;
}
