import type { BattleCard } from "@/lib/game-data";
import type { computeAdditionalCardPayment } from "./card-cost-rules";
import { emitDamageText } from "./combat-text-events";
import { UTILITY_HANDLERS } from "./effect-handlers/utility-handlers";
import type { BattleState, CombatTextEvent } from "./types";

export function spendAdditionalCardPayment(
  state: BattleState,
  card: BattleCard,
  payment: ReturnType<typeof computeAdditionalCardPayment>,
  texts: CombatTextEvent[],
): BattleState {
  if (!payment?.affordable) return state;
  const { resource, amount } = payment;
  if (resource === "crystal")
    return UTILITY_HANDLERS["lose-max-mana"](state, card, { kind: "lose-max-mana", amount }, 1, texts);
  emitDamageText(texts, "player", resource, amount, { impact: false });
  if (resource === "gold")
    return {
      ...state,
      gold: state.gold - amount,
      flags: { ...state.flags, goldSpentOnCards: state.flags.goldSpentOnCards + amount },
    };
  return { ...state, playerStatuses: { ...state.playerStatuses, [resource]: state.playerStatuses[resource] - amount } };
}
