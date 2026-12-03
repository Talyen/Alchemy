import { rollBattleChance } from "./chance-roll";
import type { BattleCard, BattleCardEffect, DamageType } from "@/lib/game-data";
import { applyDrawResult, drawFromState } from "./draw";
import { gainManaWithCombatText } from "./player-rewards";
import type { BattleState, CombatTextEvent } from "./types";
import { damageEnemyHealth } from "./health-state";
import { emitDamageText } from "./combat-text-events";
import type { CardEffectResolutionContext } from "./effect-handlers/handler-types";

/** Eligibility is captured before reactions; Health belongs to the actual target of this hit. */
export interface HitFacts {
  readonly eligibility: BattleState;
  readonly previousHealth: number;
  readonly enemyWasAlive: boolean;
  readonly killed: boolean;
  readonly resolvedDamage: number;
  readonly healthDamage: number;
  readonly critical: boolean;
}

export function reportEnemyHitDamage(
  facts: HitFacts,
  damageType: DamageType,
  texts: CombatTextEvent[],
  feedback?: CombatTextEvent["feedback"],
): void {
  if (facts.resolvedDamage <= 0) return;
  emitDamageText(texts, "enemy", damageType, facts.resolvedDamage, {
    ...(feedback ? { feedback } : {}),
    ...(facts.healthDamage !== facts.resolvedDamage ? { healthLost: facts.healthDamage } : {}),
    ...(facts.critical && facts.healthDamage > 0 ? { critical: true } : {}),
  });
}

export function applyHitHealth(state: BattleState, resolvedDamage: number, eligibility = state, critical = false) {
  const hit = damageEnemyHealth(state, resolvedDamage);
  const facts: HitFacts = {
    eligibility,
    previousHealth: hit.previousHealth,
    enemyWasAlive: hit.enemyWasAlive,
    killed: hit.killed,
    resolvedDamage,
    healthDamage: hit.healthDamage,
    critical,
  };
  return { state: hit.state, facts };
}

type DamageEffect = Extract<BattleCardEffect, { kind: "damage" }>;

export type FollowUpHitRequest =
  | Readonly<{
      source: "player-follow-up";
      damageType: DamageType;
      amount: number;
      /** Health lost to this packet before threshold healing or other reactions. */
      onDamageDealt?: (amount: number) => void;
    }>
  | Readonly<{ source: "talent-fixed" | "talent-derived"; damageType: DamageType; amount: number }>;

export type CardHitRequest = Readonly<{
  source: "card-attack";
  eligibility?: BattleState;
  forgeTriggers?: Set<string>;
  attackLeechBlock?: CardEffectResolutionContext["attackLeechBlock"];
  card: BattleCard;
  effect: DamageEffect;
  /** Already scaled and mitigated by attack orchestration. */
  resolvedDamage: number;
  bonusFreezeBuildup?: number;
  blockAbsorbed?: number;
  critical?: boolean;
  origin?: CardEffectResolutionContext["origin"];
  feedback?: CombatTextEvent["feedback"];
  onDamageDealt?: ((amount: number) => void) | undefined;
}>;

export type HitRequest =
  | CardHitRequest
  | FollowUpHitRequest
  | Readonly<{ source: "reflected-holy"; blockLost: number }>
  | Readonly<{ source: "attack-purge" }>;

function applyChanceDamageDraw(
  state: BattleState,
  chance: number,
  healthDamage: number,
  combatTexts: CombatTextEvent[],
): BattleState {
  if (healthDamage <= 0 || !rollBattleChance(chance, state)) return state;
  const drawn = applyDrawResult(state, drawFromState(state, 1), combatTexts);
  return drawn.onEmptyDraw?.(drawn, 1, combatTexts) ?? drawn;
}

export function applyBleedDamageDraw(
  state: BattleState,
  healthDamage: number,
  combatTexts: CombatTextEvent[],
): BattleState {
  return applyChanceDamageDraw(state, state.talentEffects.drawOnBleedDamageChance, healthDamage, combatTexts);
}

/** One roll per Burn packet that actually removes enemy Health. */
export function applyBurnDamageDraw(
  state: BattleState,
  healthDamage: number,
  combatTexts: CombatTextEvent[],
): BattleState {
  return applyChanceDamageDraw(state, state.trinketEffects.tatteredPagesBurnDrawChance, healthDamage, combatTexts);
}

export function applyElementalDamageManaRestore(
  state: BattleState,
  damageType: DamageType,
  healthDamage: number,
  combatTexts: CombatTextEvent[],
): BattleState {
  if (
    healthDamage <= 0 ||
    state.mana >= state.maxMana ||
    state.gearEffects.elementalDamageManaChance <= 0 ||
    (damageType !== "burn" && damageType !== "freeze" && damageType !== "holy")
  )
    return state;
  return rollBattleChance(state.gearEffects.elementalDamageManaChance, state)
    ? gainManaWithCombatText(state, 1, combatTexts, { skipFightPacing: true })
    : state;
}
