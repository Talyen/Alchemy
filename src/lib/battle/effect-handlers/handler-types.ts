import type { BattleCard, BattleCardEffect, BattleCardEffectKind } from "@/lib/game-data";
import type { BattleState, CombatTextEvent } from "../types";
import type { AttackLeechBlockBudget } from "../stun-leech-resolution";

export interface CardEffectResolutionContext {
  forgeTriggers?: Set<string>;
  attackLeechBlock?: AttackLeechBlockBudget | undefined;
  cardHealingBonus?: { remaining: number } | undefined;
  manaAtStart: number;
  thornsPaid?: number;
  origin?: "played-card" | "triggered-card" | "companion";
  feedback?: CombatTextEvent["feedback"];
  // Coordinated Strike applies to one Companion attack, including a dodged attempt.
  companionAttackBonus?: { amount: number };
  damageEffects?: Array<Extract<BattleCardEffect, { kind: "damage" }>>;
  // Dodged packets still count as attempts for encounter reactions, but they
  // resolve no damage for Unique repeats or Archery echoes.
  attackAttempted?: { value: boolean };
  onDamageDealt?: (amount: number) => void;
  onChanceResolved?: (effect: Extract<BattleCardEffect, { kind: "chance" }>, success: boolean) => void;
  /** Top-level authored effect only; recursive branches retain their original ordering. */
  onEffectResolved?: (
    effect: BattleCardEffect,
    before: BattleState,
    after: BattleState,
    texts: CombatTextEvent[],
  ) => void;
  damageMultiplier?: number;
  lastArcheryDamagePercent?: number;
  baseDamageBonus?: number;
  enemyHitFlatBonus?: number;
  guaranteedCrit?: boolean;
  /** Inspection-only authored operands, retained before choosing a conditional hit. */
  descriptionDamage?: { effect: Extract<BattleCardEffect, { kind: "damage" }>; potionMultiplier: number };
}

export function isCardEffectOrigin(context: CardEffectResolutionContext | undefined): boolean {
  return context?.origin === "played-card" || context?.origin === "triggered-card";
}

export type EffectHandler<K extends BattleCardEffectKind = BattleCardEffectKind> = (
  state: BattleState,
  card: BattleCard,
  effect: Extract<BattleCardEffect, { kind: K }>,
  potionMult: number,
  combatTexts: CombatTextEvent[],
  context?: CardEffectResolutionContext,
) => BattleState;

/** Table keys determine the effect type; recursive effects belong to orchestration. */
export type EffectHandlers = {
  [K in Exclude<BattleCardEffectKind, "chance" | "repeat-over-turns">]: EffectHandler<K>;
};
