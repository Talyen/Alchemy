import {
  harmfulPlayerStatusIds,
  isPotionCard,
  mapEffectChildren,
  type BattleCard,
  type BattleCardEffect,
} from "@/lib/game-data";
import { tryCreateMixedPotion } from "@/lib/alchemist";
import { strengthenPotion } from "@/lib/alchemist/brewing";
import { computeCardPayment, getEffectiveDamageScore, type BattleSnapshot } from "@/lib/battle";

// Visible-effect estimates for preparation, not combat predictions. Healing has
// future value here even at full Health; combat decisions use the live snapshot.
export function potionUtility(card: BattleCard): number {
  const value = (effect: BattleCardEffect): number => {
    switch (effect.kind) {
      case "damage":
        return effect.amount * (effect.damageType === "poison" ? 3 : 2);
      case "heal":
        return effect.amount * 0.75;
      case "restore-mana":
      case "draw-cards":
        return effect.amount * 2;
      case "gain-max-mana":
        return effect.amount * 5;
      case "wish":
        return effect.amount * 4;
      case "gain-gold":
        return effect.amount * 0.25;
      case "player-status":
        return effect.amount;
      case "remove-harmful-status":
        return effect.removeAll ? 3 : (effect.amount ?? 0);
      case "remove-enemy-armor":
        return 1;
      case "chance":
        return (
          effect.probability * effect.successEffects.reduce((sum, e) => sum + value(e), 0) +
          (1 - effect.probability) * effect.failureEffects.reduce((sum, e) => sum + value(e), 0)
        );
      case "repeat-over-turns":
        return effect.remainingTurns * effect.effects.reduce((sum, e) => sum + value(e), 0);
      case "random-draw":
      case "random-damage":
        return effect.minAmount + effect.maxAmount;
      case "cleanse-player-status-to-damage":
      case "companion-action":
      case "dodge-next-attack":
      case "lose-health":
      case "lose-mana":
      case "lose-max-mana":
      case "multiply-enemy-status":
      case "next-archery-free":
      case "next-hit-crit":
      case "next-hit-leech":
      case "next-hit-poison":
      case "play-next-card-twice":
      case "remove-player-status":
      case "self-damage":
      case "choose-discard-card":
      case "draw-keyword-card":
      case "heal-after-damage":
      case "heal-from-cleansed-bleed":
      case "halve-next-enemy-attack":
      case "weaken-next-hit":
      case "keep-block":
      case "prevent-stun-or-freeze":
      case "preserve-enemy-poison":
      case "purge-enemy":
      case "remove-enemy-block":
      case "reserve-mana":
      case "spend-card-resource":
      case "transfer-burn":
      case "trap-enemy-attack":
      case "summon-companion":
        return 0;
    }
  };
  return card.effects.reduce((sum, effect) => sum + value(effect), 0) / Math.max(1, card.cost);
}

export type BrewCandidate = {
  result: BattleCard;
  improvement: number;
} & ({ kind: "mix"; indices: [number, number] } | { kind: "distill"; indices: [number] });

/** Playthroughs stop acquiring potions after four. */
export function hasPotionRoom(deck: readonly BattleCard[]): boolean {
  let count = 0;
  for (const card of deck) {
    if (isPotionCard(card) && ++count === 4) return false;
  }
  return true;
}

export function* potionMixes(deck: readonly BattleCard[]): Generator<Extract<BrewCandidate, { kind: "mix" }>> {
  const potions = deck.flatMap((card, index) => (isPotionCard(card) ? [{ card, index }] : []));
  for (let a = 0; a < potions.length; a++)
    for (let b = a + 1; b < potions.length; b++) {
      const left = potions[a]!;
      const right = potions[b]!;
      const result = tryCreateMixedPotion(left.card, right.card);
      if (!result) continue;
      // One draw/Mana resolves both ingredients. Compare against the better input,
      // and give compression one point, without pretending it is a measured win delta.
      const improvement = potionUtility(result) - Math.max(potionUtility(left.card), potionUtility(right.card)) + 1;
      yield { kind: "mix", indices: [left.index, right.index], result, improvement };
    }
}

function* possibleBrews(deck: readonly BattleCard[]): Generator<BrewCandidate> {
  for (let index = 0; index < deck.length; index++) {
    const card = deck[index];
    if (!card) continue;
    const result = strengthenPotion(card);
    if (result)
      yield { kind: "distill", indices: [index], result, improvement: potionUtility(result) - potionUtility(card) };
  }
  yield* potionMixes(deck);
}

export function brewCandidates(deck: readonly BattleCard[]): BrewCandidate[] {
  return Array.from(possibleBrews(deck));
}

export function hasImprovingBrew(deck: readonly BattleCard[]): boolean {
  for (const candidate of possibleBrews(deck)) if (candidate.improvement > 0) return true;
  return false;
}

export function potionPurchaseScore(card: BattleCard, deck: readonly BattleCard[]): number {
  if (!hasPotionRoom(deck)) return -1;
  const value = potionUtility(card);
  if (value <= 0) return -1;
  const inferiorCopy = deck.some((owned) => owned.id === card.id && potionUtility(owned) > value);
  return inferiorCopy ? -1 : 1 + value / 10;
}

export function shouldPreserveConsumable(card: BattleCard, state: BattleSnapshot): boolean {
  if (!card.consume) return false;
  // Live autoplay gives fixed cleanses nominal value even without an affliction.
  // Preservation needs their current benefit, including inside Mixed Potions.
  const withoutInactiveCleanse = (effect: BattleCardEffect): BattleCardEffect =>
    effect.kind === "remove-harmful-status"
      ? { ...effect, amount: 0 }
      : mapEffectChildren(effect, withoutInactiveCleanse);
  const scoredCard = harmfulPlayerStatusIds.some((status) => state.playerStatuses[status] > 0)
    ? card
    : { ...card, effects: card.effects.map(withoutInactiveCleanse) };
  if (getEffectiveDamageScore(scoredCard, state) > 0) return false;
  const t = state.talentEffects;
  const g = state.gearEffects;
  const last = state.hand.length === 1;
  const { manaCost } = computeCardPayment(state, card);
  const payoff =
    (t.drawOnConsume > 0 && t.drawOnConsumeChance > 0) ||
    (t.goldOnConsume > 0 && t.goldOnConsumeChance > 0) ||
    (t.healOnConsume > 0 && state.playerHealth < state.playerMaxHealth) ||
    (t.forgeOnConsume > 0 && t.forgeOnConsumeChance > 0) ||
    (t.consumeDetonatesBurnChance > 0 && state.enemyStatuses.burn > 0) ||
    g.armorOnConsume > 0 ||
    (g.manaOnPaidConsume > 0 && manaCost > 0) ||
    (g.poisonTickOnConsume > 0 && state.enemyStatuses.poison > 0) ||
    (last && g.drawOnLastHandConsume > 0) ||
    (g.holyOnConsumeWithoutMana > 0 && manaCost === state.mana) ||
    state.trinketEffects.runicQuillDrawOnConsume > 0;
  return !payoff;
}
