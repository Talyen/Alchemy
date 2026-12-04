import type { BattleCardEffect } from "../types";

type Damage = Extract<BattleCardEffect, { kind: "damage" }>;
type PlayerStatus = Extract<BattleCardEffect, { kind: "player-status" }>;

export function damage(
  damageType: Damage["damageType"],
  amount: number,
  options?: Omit<Damage, "kind" | "damageType" | "amount">,
): Damage {
  return { kind: "damage", damageType, amount, ...options };
}

export function playerStatus(
  status: PlayerStatus["status"],
  amount: number,
  options?: Omit<PlayerStatus, "kind" | "status" | "amount">,
): PlayerStatus {
  return { kind: "player-status", status, amount, ...options };
}

export function chance(
  probability: number,
  successEffects: BattleCardEffect[],
  failureEffects: BattleCardEffect[] = [],
): Extract<BattleCardEffect, { kind: "chance" }> {
  return { kind: "chance", probability, successEffects, failureEffects };
}

export function repeatOverTurns(
  remainingTurns: number,
  effects: BattleCardEffect[],
): Extract<BattleCardEffect, { kind: "repeat-over-turns" }> {
  return { kind: "repeat-over-turns", remainingTurns, effects };
}

function withAmount<K extends BattleCardEffect["kind"]>(kind: K) {
  return (amount: number) => ({ kind, amount });
}

export const heal = withAmount("heal");
export const restoreMana = withAmount("restore-mana");
export const gainGold = withAmount("gain-gold");
export const drawCards = withAmount("draw-cards");
export const loseHealth = withAmount("lose-health");
export const wish = withAmount("wish");
