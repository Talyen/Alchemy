import { isMixedPotionCard, type BattleCard } from "@/lib/game-data";
import type { EncounterRewardTraitId } from "@/lib/content-systems/encounter-traits";
import { CORRUPTION_TRANSFORM_CHANCE_FRACTION } from "@/lib/game-constants";
import { pickRandom, pickWeighted } from "@/lib/rng";
import { isValidDeckIndex } from "@/lib/utils";
import { getCorruptionMutationGroups, type CorruptionMutationGroup } from "./mutations";

export { getEditableCorruptionTargets, updateCardNumericValue } from "./numeric";

export interface CorruptionResult {
  originalCard: BattleCard;
  corruptedCard: BattleCard;
  transformed: boolean;
  delta: 1 | -1;
}

export const isSpecialCorruptionCard = isMixedPotionCard;

export function canCorruptCard(card: Pick<BattleCard, "corrupted" | "transmuted">): boolean {
  return !card.corrupted && !card.transmuted;
}

function pickMutation(groups: CorruptionMutationGroup[], rng: () => number) {
  const group = pickWeighted(groups, (entry) => entry.weight, rng);
  if (!group) return undefined;
  const mutation = pickRandom(group.mutations, rng);
  return mutation ? { ...mutation, kind: group.kind } : undefined;
}

function preserveCardUid(card: BattleCard, uid: BattleCard["uid"]): BattleCard {
  const result = { ...card };
  if (uid !== undefined) result.uid = uid;
  else delete result.uid;
  return result;
}

export function corruptCard(
  selectedCard: BattleCard,
  library: BattleCard[],
  rng: () => number,
  modifiers: readonly EncounterRewardTraitId[] = [],
): CorruptionResult | null {
  if (!canCorruptCard(selectedCard)) return null;
  let groups = getCorruptionMutationGroups(selectedCard, modifiers);
  let transformed = false;
  const canTransformInto = (card: BattleCard) =>
    card.id !== selectedCard.id && canCorruptCard(card) && !isSpecialCorruptionCard(card);
  if (
    !modifiers.includes("pure-altar") &&
    (groups.length === 0 || (library.some(canTransformInto) && rng() < CORRUPTION_TRANSFORM_CHANCE_FRACTION))
  ) {
    const options: CorruptionMutationGroup[][] = [];
    for (const card of library) {
      if (!canTransformInto(card)) continue;
      const entries = getCorruptionMutationGroups(card, modifiers);
      if (entries.length > 0) options.push(entries);
    }
    const picked = pickRandom(options, rng);
    if (picked) {
      groups = picked;
      transformed = true;
    }
  }
  if (groups.length === 0) return null;
  const mutation = pickMutation(groups, rng);
  if (!mutation) return null;
  let finalCard = mutation.card;
  let finalDelta = mutation.delta;
  if (modifiers.includes("twin-offering")) {
    const secondGroups = getCorruptionMutationGroups(mutation.card, modifiers).filter(
      (group) => group.kind !== mutation.kind && group.kind !== OPPOSITE_AXIS[mutation.kind],
    );
    const second = pickMutation(secondGroups, rng);
    if (second) {
      finalCard = second.card;
      finalDelta = mutation.delta === -1 && second.delta === -1 ? -1 : 1;
    }
  }
  return {
    originalCard: selectedCard,
    corruptedCard: preserveCardUid(finalCard, selectedCard.uid),
    transformed,
    delta: finalDelta,
  };
}

const OPPOSITE_AXIS: Partial<Record<CorruptionMutationGroup["kind"], CorruptionMutationGroup["kind"]>> = {
  strengthen: "weaken",
  weaken: "strengthen",
  consume: "reusable",
  reusable: "consume",
};

export function corruptDeckCard(
  deck: BattleCard[],
  cardIndex: number,
  library: BattleCard[],
  rng: () => number,
  modifiers: readonly EncounterRewardTraitId[] = [],
): { deck: BattleCard[]; result: CorruptionResult | null } {
  if (!isValidDeckIndex(cardIndex, deck.length)) return { deck, result: null };
  const selectedCard = deck[cardIndex];
  if (!selectedCard) return { deck, result: null };
  const result = corruptCard(selectedCard, library, rng, modifiers);
  if (!result) return { deck, result: null };
  const updatedDeck = deck.slice();
  updatedDeck[cardIndex] = result.corruptedCard;
  return { deck: updatedDeck, result };
}
