import type { EffectHandlers } from "./handler-types";
import { applyPotionMultiplier } from "../amount-helpers";
import { emitNoticeText } from "../combat-text-events";
import { applyEmergencyWishForEmptyDraw, applyWishEffect } from "../wish";
import { resolvePendingBattleReactions } from "../enemy-attack-damage";
import { drawFromState, applyDrawResult } from "../draw";
import { getBattleRng, rngInt } from "@/lib/rng";
import type { BattleState, CombatTextEvent } from "../types";

const RANGE_BOUNDS_MESSAGE = "maxAmount must be >= minAmount";

export function rangeBoundsError(kind: string): Error {
  return new Error(`[Battle] ${kind} ${RANGE_BOUNDS_MESSAGE}`);
}

export function drawCardsWithEmergencyWish(
  state: BattleState,
  amount: number,
  combatTexts: CombatTextEvent[],
  feedback?: CombatTextEvent["feedback"],
): BattleState {
  const next = applyDrawResult(state, drawFromState(state, amount), combatTexts, feedback);
  return applyEmergencyWishForEmptyDraw(next, amount, combatTexts);
}

export const SIMPLE_HANDLERS = {
  "random-draw": (state, _card, effect, potionMult, combatTexts, context) => {
    if (effect.maxAmount < effect.minAmount) throw rangeBoundsError("random-draw");
    state.observer?.descriptionMagnitude?.("minAmount", applyPotionMultiplier(effect.minAmount, potionMult));
    state.observer?.descriptionMagnitude?.("maxAmount", applyPotionMultiplier(effect.maxAmount, potionMult));
    const amount = effect.minAmount + rngInt(getBattleRng(state), effect.maxAmount - effect.minAmount + 1);
    const scaledAmount = applyPotionMultiplier(amount, potionMult);
    return drawCardsWithEmergencyWish(state, scaledAmount, combatTexts, context?.feedback);
  },
  wish: (state, card, effect, potionMult, combatTexts, context) => {
    if (effect.companionIfAbsent && state.activeCompanion) return state;
    const adjustedWish = applyPotionMultiplier(effect.amount, potionMult);
    state.observer?.descriptionMagnitude?.("amount", adjustedWish);
    if (adjustedWish > 0)
      emitNoticeText(combatTexts, "player", "wish", "", {
        ...(context?.feedback ? { feedback: context.feedback } : {}),
      });
    return applyWishEffect(
      state,
      card,
      adjustedWish,
      combatTexts,
      {
        kind: "each-step",
        settle: resolvePendingBattleReactions,
      },
      effect.companionIfAbsent === true,
    );
  },
  "draw-cards": (state, _card, effect, potionMult, combatTexts, context) => {
    const amount = applyPotionMultiplier(effect.amount, potionMult);
    state.observer?.descriptionMagnitude?.("amount", amount);
    return drawCardsWithEmergencyWish(state, amount, combatTexts, context?.feedback);
  },
} satisfies Partial<EffectHandlers>;
