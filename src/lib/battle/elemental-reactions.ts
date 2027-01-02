import { resolveReactionAction } from "./action-context";
import { REACTION_CONFIG } from "../game-constants";
import type { CardEffectResolutionContext } from "./effect-handlers/handler-types";
import type { BattleSnapshot, BattleState, CombatTextEvent } from "./types";
import type { DamageType } from "@/lib/game-data";
import { REACTION_DEFINITIONS, type ReactionId } from "./reaction-definitions";
import { getReactionBonus, isReactionPrepared } from "./elemental-reaction-state";
import { getBattleOutcome } from "./battle-outcome";
import { mergeCombatText, emitDamageText } from "./combat-text-events";
import { damageEnemyHealth } from "./health-state";
import { applyBlockReward, applyHealingWithCombatText, applyHitEpilogue } from "./player-rewards";
import { decayArmorAfterDamage } from "./status-helpers";
import { detonateEnemyStatuses, projectEnemyDotDamage, type EnemyDotStatus } from "./dot-resolve";
import { stripEnemyArmor, stripEnemyBlock } from "./enemy-mitigation-state";
import { applyEnemyPurge } from "./enemy-purge";

type ReactionDamageKey = "shatterDamage" | "frostfireDamage" | "ruptureDamage";
export interface ReactionPayoff {
  id: ReactionId;
  damage: number;
  /** Consecration pays its hit back as Block instead of dealing bonus damage. */
  block?: number;
  /** Bleed the same hit already detonated, which Bloodboil still heals for. */
  spentBleed?: number;
}
const STORED_REACTION_KEYS: Partial<Record<ReactionId, ReactionDamageKey>> = {
  shatter: "shatterDamage",
  frostfire: "frostfireDamage",
  rupture: "ruptureDamage",
};
export const REACTION_DETONATIONS: Readonly<Record<ReactionId, readonly EnemyDotStatus[]>> = {
  shatter: [],
  frostfire: ["burn"],
  rupture: ["bleed"],
  toxicShock: ["poison"],
  consecration: ["bleed"],
  venomflash: ["poison", "burn"],
  bloodboil: ["burn"],
};

function announceReaction(state: BattleState, texts: CombatTextEvent[], id: ReactionId) {
  state.observer?.reaction?.(id);
  const { text, stat } = REACTION_DEFINITIONS[id];
  mergeCombatText(texts, { target: "enemy", kind: "notice", signal: "reaction", reactionId: id, text, stat });
}

export function canInitiateElementalReaction(state: BattleState, context?: CardEffectResolutionContext): boolean {
  return (
    state.reactionSpent !== true &&
    (!state.action || state.action.source === "companion") &&
    (context?.origin === undefined ||
      context.origin === "played-card" ||
      context.origin === "triggered-card" ||
      context.origin === "companion")
  );
}
export function canShatter(state: BattleSnapshot, damageType: DamageType): boolean {
  return damageType === "physical" && state.enemyCC.freezeSkipTurns > 0 && state.reactions.shatterDamage > 0;
}

/** Shatter claims the action before mitigation. Other finishers check the hit before follow-ups settle. */
export function getAttackReactionPayoff(
  before: BattleSnapshot,
  after: BattleSnapshot & { reactionSpent?: boolean },
  damageType: DamageType,
  healthDamage: number,
  shatterTriggered: boolean,
): ReactionPayoff | undefined {
  if (shatterTriggered) return { id: "shatter", damage: before.reactions.shatterDamage };
  if (after.reactionSpent) return;
  if (
    damageType === "freeze" &&
    before.enemyCC.freezeSkipTurns === 0 &&
    after.enemyCC.freezeSkipTurns > 0 &&
    isReactionPrepared(before, "frostfire") &&
    after.reactions.frostfireDamage > 0
  )
    return { id: "frostfire", damage: after.reactions.frostfireDamage };
  if (healthDamage <= 0) return;
  if (damageType === "bleed" && before.enemyCC.stunSkipTurns > 0 && before.reactions.ruptureDamage > 0)
    return { id: "rupture", damage: before.reactions.ruptureDamage };
  if (damageType === "bleed" && isReactionPrepared(before, "bloodboil")) return { id: "bloodboil", damage: 0 };
  if (damageType === "holy" && before.enemyStatuses.bleed > 0)
    return { id: "consecration", damage: 0, block: healthDamage };
  if (damageType === "burn" && isReactionPrepared(before, "venomflash"))
    return { id: "venomflash", damage: getReactionBonus(before.reactions.naturalPoisonDamage) };
  return undefined;
}

export function applyShatter(state: BattleState, texts: CombatTextEvent[]): BattleState {
  const { block } = state.enemyMitigation;
  const next = spendReactionPreparation(stripEnemyBlock(state), "shatter");
  announceReaction(state, texts, "shatter");
  if (block > 0) emitDamageText(texts, "enemy", "block", block, { impact: false });
  return next;
}

export function spendReactionPreparation(state: BattleState, id: ReactionId): BattleState {
  const reactions = { ...state.reactions };
  const stored = STORED_REACTION_KEYS[id];
  if (stored) reactions[stored] = 0;
  if (REACTION_DETONATIONS[id].includes("poison")) reactions.naturalPoisonDamage = 0;
  return { ...state, reactions, reactionSpent: true };
}

export function projectReactionDamage(state: BattleState, payoff: ReactionPayoff): number {
  return REACTION_DETONATIONS[payoff.id].reduce(
    (total, status) => total + projectEnemyDotDamage(state, status, "remaining-ticks"),
    payoff.damage,
  );
}

/** Native detonation pays its usual rewards; the additional bonus is already resolved. */
function resolveElementalReactionDamage(
  state: BattleState,
  payoff: ReactionPayoff,
  texts: CombatTextEvent[],
): BattleState {
  if (getBattleOutcome(state) !== null || (state.reactionSpent && payoff.id !== "shatter")) return state;
  const marked = spendReactionPreparation(state, payoff.id);
  if (payoff.id !== "shatter") announceReaction(state, texts, payoff.id);
  const ingredients = REACTION_DETONATIONS[payoff.id];
  const detonationTexts: CombatTextEvent[] = [];
  let next = detonateEnemyStatuses(marked, ingredients, detonationTexts, "remaining-ticks");
  for (const event of detonationTexts) {
    if (event.kind === "damage" && event.target === "enemy" && event.detonation) {
      mergeCombatText(texts, { ...event, reactionId: payoff.id, additive: false });
    } else mergeCombatText(texts, event);
  }
  if (payoff.damage > 0 && getBattleOutcome(next) === null) {
    const hit = damageEnemyHealth(next, payoff.damage);
    next = decayArmorAfterDamage(hit.state, payoff.damage, "enemy", texts);
    emitDamageText(texts, "enemy", REACTION_DEFINITIONS[payoff.id].stat, payoff.damage, {
      additive: false,
      reactionId: payoff.id,
      healthLost: hit.healthDamage,
    });
    next = applyHitEpilogue(next, hit.previousHealth, texts, state.enemyStatuses, state.playerStatuses.forge);
  }
  switch (payoff.id) {
    case "shatter":
      break;
    case "frostfire": {
      const armor = next.enemyMitigation.armor;
      next = stripEnemyArmor(next);
      if (armor > 0) emitDamageText(texts, "enemy", "armor", armor, { impact: false });
      break;
    }
    case "rupture":
      next = {
        ...next,
        reactions: {
          ...next.reactions,
          healingReductionTurns: Math.max(REACTION_CONFIG.ruptureTurns, next.reactions.healingReductionTurns),
        },
      };
      break;
    case "toxicShock":
      next = { ...next, reactions: { ...next.reactions, weakenNextAttack: true } };
      break;
    case "consecration":
      // The hit already carries fight pacing, so the Block matches the number on the enemy.
      if (payoff.block && next.playerHealth > 0)
        next = applyBlockReward(next, payoff.block, texts, { skipFightPacing: true });
      break;
    case "venomflash":
      next = applyEnemyPurge(next, 1, texts);
      break;
    case "bloodboil":
      // Bleed stacks already carry fight pacing, so the heal matches the number on the enemy.
      if (next.playerHealth > 0)
        next = applyHealingWithCombatText(next, state.enemyStatuses.bleed + (payoff.spentBleed ?? 0), texts, {
          skipFightPacing: true,
        });
      break;
  }
  return next;
}

export function applyElementalReactionDamage(
  state: BattleState,
  payoff: ReactionPayoff,
  texts: CombatTextEvent[],
): BattleState {
  return resolveReactionAction(state, (current) => ({ state: resolveElementalReactionDamage(current, payoff, texts) }))
    .state;
}
