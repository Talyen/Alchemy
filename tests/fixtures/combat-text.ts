import type { NumericCombatTextEvent } from "@/lib/battle/types";

type NumericDetails = Omit<NumericCombatTextEvent, "kind" | "target" | "stat" | "amount">;

function numericEvent<K extends NumericCombatTextEvent["kind"]>(kind: K) {
  return (
    target: NumericCombatTextEvent["target"],
    stat: NumericCombatTextEvent["stat"],
    amount: number,
    details?: NumericDetails,
  ) => ({
    target,
    kind,
    stat,
    amount,
    ...details,
  });
}

export const damageText = numericEvent("damage");
export const healText = numericEvent("heal");
export const statusText = numericEvent("status");
export const multiplyText = numericEvent("multiply");
