import { resolveReactionAction } from "./action-context";
import { REACTION_CONFIG } from "../game-constants";
import type { CardEffectResolutionContext } from "./effect-handlers/handler-types";
import type { BattleSnapshot, BattleState, CombatTextEvent } from "./types";
import type { DamageType } from "@/lib/game-data";
import { REACTION_DEFINITIONS, type ReactionId } from "./reaction-definitions";
import { getReactionBonus, isReactionDotPrepared, REACTION_DOT_KEYS } from "./elemental-reaction-state";
import { getBattleOutcome } from "./battle-outcome";
import { mergeCombatText, emitDamageText } from "./combat-text-events";
import { damageEnemyHealth } from "./health-state";
import { applyBlockReward, applyHitEpilogue } from "./player-rewards";
import { decayArmorAfterDamage } from "./status-helpers";
import { detonateEnemyStatuses, projectEnemyDotDamage, type EnemyDotStatus } from "./dot-resolve";
import { stripEnemyArmor, stripEnemyBlock } from "./enemy-mitigation-state";
import { purgeEnemyBenefits, applyPurgeGearRewards } from "./enemy-purge";

type ReactionDamageKey = "shatterDamage" | "frostfireDamage" | "ruptureDamage";
export interface ReactionPayoff {
  id: ReactionId;
  damage: number;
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
};

function announceReaction(texts: CombatTextEvent[], id: ReactionId) {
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
    isReactionDotPrepared(before, "burn") &&
    after.reactions.frostfireDamage > 0
  )
    return { id: "frostfire", damage: after.reactions.frostfireDamage };
  if (healthDamage <= 0) return;
  if (
    damageType === "bleed" &&
    before.enemyCC.stunSkipTurns > 0 &&
    before.reactions.ruptureDamage > 0 &&
    isReactionDotPrepared(before, "bleed")
  )
    return { id: "rupture", damage: before.reactions.ruptureDamage };
  if (damageType === "holy" && isReactionDotPrepared(before, "bleed"))
    return { id: "consecration", damage: getReactionBonus(before.reactions.naturalBleedDamage) };
  if (damageType === "burn" && isReactionDotPrepared(before, "poison"))
    return { id: "venomflash", damage: getReactionBonus(before.reactions.naturalPoisonDamage) };
}

export function applyShatter(state: BattleState, texts: CombatTextEvent[]): BattleState {
  const { block } = state.enemyMitigation;
  const next = spendReactionPreparation(stripEnemyBlock(state), "shatter");
  announceReaction(texts, "shatter");
  if (block > 0) emitDamageText(texts, "enemy", "block", block, { impact: false });
  return next;
}

export function spendReactionPreparation(state: BattleState, id: ReactionId): BattleState {
  const reactions = { ...state.reactions };
  const stored = STORED_REACTION_KEYS[id];
  if (stored) reactions[stored] = 0;
  for (const status of REACTION_DETONATIONS[id]) reactions[REACTION_DOT_KEYS[status]] = 0;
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
  if (getBattleOutcome(state) !== null || payoff.damage <= 0 || (state.reactionSpent && payoff.id !== "shatter"))
    return state;
  const marked = spendReactionPreparation(state, payoff.id);
  if (payoff.id !== "shatter") announceReaction(texts, payoff.id);
  const ingredients = REACTION_DETONATIONS[payoff.id];
  const detonationTexts: CombatTextEvent[] = [];
  let damage = 0;
  let next = detonateEnemyStatuses(marked, ingredients, detonationTexts, "remaining-ticks", undefined, (amount) => {
    damage = amount;
  });
  for (const event of detonationTexts) {
    if (event.kind === "damage" && event.target === "enemy" && event.detonation) {
      mergeCombatText(texts, { ...event, reactionId: payoff.id, additive: false });
    } else mergeCombatText(texts, event);
  }
  if (getBattleOutcome(next) === null) {
    const hit = damageEnemyHealth(next, payoff.damage);
    damage += hit.healthDamage;
    next = decayArmorAfterDamage(hit.state, payoff.damage, "enemy", texts);
    emitDamageText(texts, "enemy", REACTION_DEFINITIONS[payoff.id].stat, payoff.damage, {
      additive: false,
      reactionId: payoff.id,
      healthLost: hit.healthDamage,
    });
    next = applyHitEpilogue(
      next,
      hit.previousHealth,
      hit.enemyWasAlive,
      texts,
      state.enemyStatuses,
      state.playerStatuses.forge >= 5,
    );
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
      if (damage > 0 && next.playerHealth > 0)
        next = applyBlockReward(
          next,
          Math.max(1, Math.round(damage * REACTION_CONFIG.consecrationBlockFraction)),
          texts,
        );
      break;
    case "venomflash": {
      const purged = purgeEnemyBenefits(next, 1, texts);
      next = applyPurgeGearRewards(purged.state, purged.removed, texts);
      break;
    }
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
