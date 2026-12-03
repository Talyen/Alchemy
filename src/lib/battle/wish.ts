import { getBattleOutcome } from "./battle-outcome";
import { rollBattleChance } from "./chance-roll";
import type { ReactionBoundary } from "./battle-sequence";
import { resolveWishRewards, upgradeWishCard } from "./wish-rewards";
import { hasEncounterBenefit } from "./encounter-trait-state";
import { getOfferableCardPoolView, isCompanionSummonCard, selectRewardCards, type BattleCard } from "@/lib/game-data";
import { cardHasKeyword } from "./card-classification";
import { addCardToHandOrQueue, deliverPendingHandCards, refillEmptyDrawPile, reservedDiscardUids } from "./draw";
import type { BattleSnapshot, BattleState, CombatTextEvent } from "./types";
import { getBattleRng, pickRandom } from "@/lib/rng";
import { WISH_CHOICE_COUNT } from "../game-constants";
import { appendUniqueMany } from "@/lib/utils";

export { upgradeWishCard } from "./wish-rewards";

export function buildWishOptions(
  state: BattleState,
  card: Pick<BattleCard, "id"> | undefined,
  companionOnly = false,
): BattleCard[] {
  const baseCount =
    WISH_CHOICE_COUNT +
    (!state.flags.encounterWishUsed && hasEncounterBenefit(state, "wishful") ? 1 : 0) +
    (rollBattleChance(state.talentEffects.wishExtraChoiceChance, state) ? 1 : 0);

  const candidates = getOfferableCardPoolView().filter(
    (candidate) => candidate.id !== card?.id && (!companionOnly || isCompanionSummonCard(candidate)),
  );
  const fullDeck = [...state.deck, ...state.hand, ...state.pendingHandCards, ...state.discard, ...state.exhausted];
  const battleRng = getBattleRng(state);
  let undiscovered: BattleCard[] = [];
  if (state.talentEffects.wishUndiscoveredCards) {
    if (state.discoveredCardIds.length === 0) undiscovered = candidates;
    else {
      const discovered = new Set(state.discoveredCardIds);
      undiscovered = candidates.filter((candidate) => !discovered.has(candidate.id));
    }
  }
  const guaranteed = undiscovered.length > 0 ? selectRewardCards(fullDeck, undiscovered, 1, [], battleRng) : [];
  const selected = [...guaranteed];
  const remaining = selectRewardCards(
    fullDeck,
    candidates,
    Math.min(baseCount, candidates.length) - guaranteed.length,
    guaranteed,
    battleRng,
  );
  for (const candidate of remaining) selected.push(candidate);

  const ordinarySlot = selected.length - 1;
  if (
    state.gearEffects.wishGuaranteesConsume > 0 &&
    ordinarySlot >= guaranteed.length &&
    !selected.some((candidate) => candidate.consume)
  ) {
    const consumePool = candidates.filter((candidate) => candidate.consume);
    const [offering] = selectRewardCards(fullDeck, consumePool, 1, selected, battleRng);
    if (offering) selected[ordinarySlot] = offering;
  }

  // Complete the ordinary offer, including Book of Offerings, before drawing bonus choices.
  if (card && state.trinketEffects.extraCardWishChoices > 0) {
    selected.push(
      ...selectRewardCards(fullDeck, candidates, state.trinketEffects.extraCardWishChoices, selected, battleRng),
    );
  }

  if (state.talentEffects.wishCardsUpgraded) {
    for (let index = 0; index < selected.length; index++) selected[index] = upgradeWishCard(selected[index]!);
  }
  return selected;
}

export function applyWishEffect(
  state: BattleState,
  card: Pick<BattleCard, "id"> | undefined,
  amount: number,
  combatTexts: CombatTextEvent[],
  reactions: ReactionBoundary = { kind: "enclosing-action" },
  companionOnly = false,
) {
  const wishCount = Math.max(0, Math.round(amount));
  if (wishCount <= 0) return state;

  const nextWishOptions: BattleCard[][] = [];
  for (let index = 0; index < wishCount; index += 1) {
    const sample = () => buildWishOptions(state, card, companionOnly);
    const options = state.sampleWishOptions?.(sample) ?? { cards: sample(), deferred: false };
    // During hypothetical resolution the offer remains pending without picking
    // card identities. Immediate Wish rewards still use their production order.
    if (options.deferred || options.cards.length > 0) nextWishOptions.push(options.cards);
    if (hasEncounterBenefit(state, "wishful")) state = { ...state, flags: { ...state.flags, encounterWishUsed: true } };
  }
  const queuedOptions = nextWishOptions;
  const nextState: BattleState =
    state.wishOptions || queuedOptions.length === 0
      ? { ...state, wishQueue: [...state.wishQueue, ...queuedOptions] }
      : {
          ...state,
          wishOptions: queuedOptions[0] ?? [],
          wishQueue: [...state.wishQueue, ...queuedOptions.slice(1)],
        };

  return resolveWishRewards(nextState, wishCount, combatTexts, reactions);
}

/**
 * Empty draw piles are a player-facing emergency, not a new card source.
 * Reuse the normal Wish pipeline so existing rewards and random offer rules
 * apply consistently; an absent source leaves every real card eligible.
 */
export function applyEmergencyWish(state: BattleState, combatTexts: CombatTextEvent[] = []) {
  return applyWishEffect(state, undefined, 1, combatTexts, { kind: "enclosing-action" });
}

export function applyEmergencyWishForEmptyDraw(state: BattleState, amount: number, combatTexts: CombatTextEvent[]) {
  return amount > 0 &&
    state.turnPhase === "player" &&
    getBattleOutcome(state) === null &&
    !state.wishOptions &&
    state.hand.length === 0 &&
    state.pendingHandCards.length === 0 &&
    state.deck.length === 0 &&
    state.discard.length === 0
    ? applyEmergencyWish(state, combatTexts)
    : state;
}

export function offerDiscardChoice<T extends BattleSnapshot>(state: T, keyword: "burn"): T {
  let nextCardUid = state.nextCardUid;
  const cards: Array<BattleCard & { uid: number }> = [];
  const discard = state.discard.map((card) => {
    if (!cardHasKeyword(card, keyword)) return card;
    const choice = { ...card, uid: card.uid ?? nextCardUid++ };
    cards.push(choice);
    return card.uid === undefined ? choice : card;
  });
  if (cards.length === 0) return state;
  return state.wishOptions
    ? {
        ...state,
        discard,
        nextCardUid,
        queuedDiscardChoices: [...state.queuedDiscardChoices, cards.map(({ uid }) => uid)],
      }
    : {
        ...state,
        discard,
        nextCardUid,
        wishOptions: cards,
        flags: { ...state.flags, recoveringDiscard: true },
      };
}

function openQueuedDiscardChoice<T extends BattleSnapshot>(state: T): T {
  if (state.wishOptions || state.queuedDiscardChoices.length === 0) return state;
  for (const [index, choice] of state.queuedDiscardChoices.entries()) {
    const uids = new Set(choice);
    const options = state.discard.filter((card) => card.uid !== undefined && uids.has(card.uid));
    if (options.length > 0)
      return {
        ...state,
        wishOptions: options,
        queuedDiscardChoices: state.queuedDiscardChoices.slice(index + 1),
        flags: { ...state.flags, recoveringDiscard: true },
      };
  }
  return { ...state, queuedDiscardChoices: [] };
}

export function reconcileDiscardChoice<T extends BattleSnapshot>(state: T): T {
  if (!state.flags.recoveringDiscard) return openQueuedDiscardChoice(state);
  // Only instances present when the effect fired can be recovered. In
  // particular, the Rekindle that opened the modal is discarded afterward.
  const offered = new Map(state.wishOptions?.map(({ uid, id }) => [uid, id]));
  const cards = state.discard.filter((card) => card.uid !== undefined && offered.get(card.uid) === card.id);
  if (cards.length > 0) {
    const unchanged =
      cards.length === state.wishOptions?.length && cards.every((card, index) => card === state.wishOptions?.[index]);
    return unchanged ? state : { ...state, wishOptions: cards };
  }
  const [wishOptions = null, ...wishQueue] = state.wishQueue;
  return openQueuedDiscardChoice({
    ...state,
    wishOptions,
    wishQueue,
    flags: { ...state.flags, recoveringDiscard: false },
  });
}

export function restoreDiscardChoice(state: BattleSnapshot, hadLegacyQueuedChoice: boolean): BattleSnapshot {
  // Earlier current-format saves used a flag for one recovery waiting behind Wish.
  const restored =
    hadLegacyQueuedChoice && state.queuedDiscardChoices.length === 0 ? offerDiscardChoice(state, "burn") : state;
  return reconcileDiscardChoice(restored);
}

export function chooseWishCard(state: BattleState, cardId: string, cardUid?: number) {
  const chosenCard = state.wishOptions?.find(
    (card) => card.id === cardId && (cardUid === undefined || card.uid === cardUid),
  );
  if (!chosenCard) {
    return state;
  }

  const [nextWishOptions = null, ...wishQueue] = state.wishQueue;
  if (state.flags.recoveringDiscard) {
    const index = state.discard.findIndex((card) => card.id === chosenCard.id && card.uid === chosenCard.uid);
    const recovered = state.discard[index];
    if (!recovered) return reconcileDiscardChoice(state);
    const next = {
      ...state,
      wishOptions: nextWishOptions,
      wishQueue,
      discard: state.discard.filter((_, itemIndex) => itemIndex !== index),
      flags: { ...state.flags, recoveringDiscard: false },
    };
    const completed = openQueuedDiscardChoice(
      recovered.uid === undefined
        ? addCardToHandOrQueue(next, recovered)
        : deliverPendingHandCards({ ...next, pendingHandCards: [...next.pendingHandCards, recovered] }),
    );
    if (getBattleOutcome(completed) !== null) return completed;
    // Returning Flight can owe a card that Rekindle was still offering at turn start.
    const reserved = reservedDiscardUids(completed);
    const returns = completed.discard.filter(
      (card) =>
        card.uid !== undefined &&
        completed.uniqueGear.returningFlightUids.includes(card.uid) &&
        state.wishOptions?.some((option) => option.uid === card.uid) &&
        !reserved?.has(card.uid),
    );
    const delivered =
      returns.length === 0
        ? completed
        : deliverPendingHandCards({
            ...completed,
            discard: completed.discard.filter((card) => !returns.includes(card)),
            pendingHandCards: [...completed.pendingHandCards, ...returns],
          });
    return refillEmptyDrawPile(delivered);
  }
  let nextState = addCardToHandOrQueue({ ...state, wishOptions: nextWishOptions, wishQueue }, chosenCard);
  const acquiredIds = [chosenCard.id];
  const chance = nextState.talentEffects.declinedWishCardChance;
  if (!(chance <= 0)) {
    const declinedCards = state.wishOptions!.filter((card) => card.id !== chosenCard.id);
    if (declinedCards.length > 0 && rollBattleChance(chance, nextState)) {
      const bonusCard = pickRandom(declinedCards, getBattleRng(nextState));
      if (bonusCard) {
        nextState = addCardToHandOrQueue(nextState, bonusCard);
        acquiredIds.push(bonusCard.id);
      }
    }
  }
  return openQueuedDiscardChoice({
    ...nextState,
    discoveredCardIds: appendUniqueMany(nextState.discoveredCardIds, acquiredIds),
  });
}
