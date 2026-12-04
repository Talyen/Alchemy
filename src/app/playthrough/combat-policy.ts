import {
  computeCardPayment,
  getEffectiveDamageScore,
  getImmediateDamage,
  getImmediateDefense,
  hasPotentialLethalSelfCost,
  isAttackCard,
  type BattleSnapshot,
} from "@/lib/battle";
import type { BattleCard, BattleCardEffect } from "@/lib/game-data";
import { HALF_DIVISOR } from "@/lib/game-constants";
import { shouldPreserveConsumable } from "./brewing-policy";
import type { CareerConfig, PlayerChoice } from "./types";

function convertsManaToDefense(effects: readonly BattleCardEffect[]): boolean {
  return effects.some((effect) => {
    if (effect.kind === "chance")
      return convertsManaToDefense(effect.successEffects) || convertsManaToDefense(effect.failureEffects);
    return (
      effect.kind === "player-status" &&
      effect.convertCurrentMana !== undefined &&
      (effect.status === "block" || effect.status === "armor")
    );
  });
}

/** Scores only the supplied playable cards. It never previews hidden attacks or consumes RNG. */
export function scoreCombatCards(
  cards: readonly BattleCard[],
  state: BattleSnapshot,
  policy: CareerConfig["combatPolicy"],
  defenseOnlyTurns?: number,
): number[] {
  const modern = defenseOnlyTurns !== undefined;
  const scores = cards.map((card) => {
    if (
      modern &&
      policy !== "random-playable" &&
      (hasPotentialLethalSelfCost(card, state) || shouldPreserveConsumable(card, state))
    )
      return -1;
    switch (policy) {
      case "random-playable":
        return 1;
      case "greedy-damage":
        return getImmediateDamage(card, state);
      case "defensive-random":
        return state.playerHealth <= state.playerMaxHealth / HALF_DIVISOR &&
          getImmediateDefense(card, modern ? state : undefined) > 0
          ? 2
          : 1;
      case "greedy-effective-damage":
        return getEffectiveDamageScore(card, state);
    }
  });
  // Keep emergency defense at full priority for the first two defensive turns.
  if (
    !modern ||
    policy === "random-playable" ||
    !(state.mana > 0 && (state.playerHealth > state.playerMaxHealth / HALF_DIVISOR || defenseOnlyTurns >= 2))
  )
    return scores;
  const bestAttack = cards.reduce(
    (best, card, index) => (isAttackCard(card) ? Math.max(best, scores[index]!) : best),
    0,
  );
  if (bestAttack <= 0) return scores;
  const defenseCap = bestAttack / HALF_DIVISOR;
  scores.forEach((score, index) => {
    if (score <= defenseCap) return;
    const card = cards[index]!;
    if (isAttackCard(card) || getImmediateDefense(card, state) <= 0) return;
    if (convertsManaToDefense(card.effects) || computeCardPayment(state, card).manaCost === state.mana)
      scores[index] = Math.min(score, defenseCap);
  });
  return scores;
}

/** Actor-local history advances only after committed commands, never on observation. */
export function createCombatProgress() {
  let defenseOnlyTurns = 0;
  let attacked = false;
  let enemyHealthAtTurnStart: number | undefined;
  return {
    defenseOnlyTurns: () => defenseOnlyTurns,
    committed(before: BattleSnapshot, after: BattleSnapshot, choice: PlayerChoice) {
      if (choice.kind === "play" || choice.kind === "wish") {
        enemyHealthAtTurnStart ??= before.enemyHealth;
        const card = choice.kind === "play" ? before.hand[choice.index ?? -1] : undefined;
        attacked ||= card !== undefined && isAttackCard(card);
      } else if (choice.kind === "end-turn") {
        const progressed = attacked || after.enemyHealth < (enemyHealthAtTurnStart ?? before.enemyHealth);
        defenseOnlyTurns = progressed ? 0 : defenseOnlyTurns + 1;
        attacked = false;
        enemyHealthAtTurnStart = undefined;
      } else {
        defenseOnlyTurns = 0;
        attacked = false;
        enemyHealthAtTurnStart = undefined;
      }
    },
  };
}
