import type { BattleCardEffect } from "@/lib/game-data";

type DamageEffect = Extract<BattleCardEffect, { kind: "damage" }>;

/** Resolve the Frozen alternative before hits or reactions change control. */
export function resolveConditionalCardDamage(
  effect: DamageEffect,
  targetFrozen: boolean,
  targetBleeding: boolean,
): DamageEffect {
  const { damageTypeIfTargetFrozen, amountIfTargetFrozen, bonusIfTargetBleeding, ...resolved } = effect;
  if (damageTypeIfTargetFrozen && targetFrozen) {
    resolved.damageType = damageTypeIfTargetFrozen;
    resolved.amount = amountIfTargetFrozen ?? resolved.amount;
  }
  if (targetBleeding && bonusIfTargetBleeding !== undefined) resolved.amount += bonusIfTargetBleeding;
  return resolved;
}
