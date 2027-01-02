import type { EffectHandlers } from "./handler-types";
import { applyPotionMultiplier } from "../amount-helpers";
import type { BattleState, CombatTextEvent } from "../types";
import { addEnemyStatus } from "../status-state";
import { emitEnemyBuildupImmunity, emitMultiplyText } from "../combat-text-events";
import { UTILITY_HANDLERS } from "./utility-handlers";
import { tryTriggerEnemyFreeze } from "../damage-status-riders";
import { resolveStunTrigger } from "../stun-leech-resolution";
import { dealDamageToEnemy } from "../damage";
import {
  applyElementalReactionDamage,
  canInitiateElementalReaction,
  getAttackReactionPayoff,
} from "../elemental-reactions";
import type { EnemyStatusId } from "@/lib/game-data";

function resolveEnemyStatusCcTrigger(
  preHitState: BattleState,
  nextState: BattleState,
  status: EnemyStatusId,
  combatTexts: CombatTextEvent[],
  canReact: boolean,
): BattleState {
  if (status === "freeze") {
    const frozen = tryTriggerEnemyFreeze(preHitState, nextState, combatTexts);
    const payoff = canReact ? getAttackReactionPayoff(preHitState, frozen, "freeze", 0, false) : undefined;
    return payoff ? applyElementalReactionDamage(frozen, payoff, combatTexts) : frozen;
  }
  if (status === "stun") return resolveStunTrigger(nextState, combatTexts);
  return nextState;
}

export const STATUS_HANDLERS = {
  "multiply-enemy-status": (state, card, effect, _potionMult, combatTexts, context) => {
    const current = state.enemyStatuses[effect.status];
    if (current <= 0) return state;
    const delta = Math.round(current * (effect.factor - 1));
    if (effect.status === "stun" || effect.status === "freeze") {
      emitEnemyBuildupImmunity(state, effect.status, delta, combatTexts);
    }
    // Multiplication adds stacks subject to resistance, but is not another
    // attack eligible for the room's attack buildup bonus.
    const nextState = addEnemyStatus(state, effect.status, delta, {
      attackBuildup: false,
      combatTexts,
    });
    const added = nextState.enemyStatuses[effect.status] - current;
    if (added <= 0) return nextState;
    emitMultiplyText(combatTexts, "enemy", effect.status, added, {
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });

    // A Freeze attack that doubles its own buildup still Freezes as that attack, so it can release Frostfire.
    const attacks = card.effects.some((other) => other.kind === "damage" && other.damageType === effect.status);
    return resolveEnemyStatusCcTrigger(
      state,
      nextState,
      effect.status,
      combatTexts,
      attacks && canInitiateElementalReaction(state, context),
    );
  },
  "cleanse-player-status-to-damage": (state, card, effect, potionMult, combatTexts, context) => {
    const stacks = state.playerStatuses[effect.status];
    if (stacks <= 0) return state;

    const cleansed = UTILITY_HANDLERS["remove-player-status"](
      state,
      card,
      { kind: "remove-player-status", status: effect.status },
      1,
      combatTexts,
      context,
    );
    const amount = applyPotionMultiplier(stacks, potionMult);

    return dealDamageToEnemy(
      cleansed,
      card,
      { kind: "damage", damageType: effect.damageType, amount, ...(effect.lifesteal ? { lifesteal: true } : {}) },
      combatTexts,
      context,
    );
  },
} satisfies Partial<EffectHandlers>;
