import {
  ELEMENTAL_REACTION_DAMAGE_PERCENT,
  ELEMENTAL_REACTION_MIN_DAMAGE,
  PERCENT_DENOMINATOR,
  BOSS_HEALTH_MULTIPLIER,
  ELITE_HP_MULTIPLIER,
  REACTION_CONFIG,
} from "../game-constants";
import type { ReactionId } from "./reaction-definitions";
import type { BattleSnapshot, BattleState } from "./types";

/** Readiness and earned damage, independent of turn flags. */
export interface ElementalReactionState {
  /** Health lost to scheduled Poison ticks; pays Venomflash's bonus. */
  naturalPoisonDamage: number;
  ruptureDamage: number;
  pendingToxicShock: number;
  healingReductionTurns: number;
  weakenNextAttack: boolean;
  shatterDamage: number;
  frostfireDamage: number;
}

export function createElementalReactionState(): ElementalReactionState {
  return {
    naturalPoisonDamage: 0,
    ruptureDamage: 0,
    pendingToxicShock: 0,
    healingReductionTurns: 0,
    weakenNextAttack: false,
    shatterDamage: 0,
    frostfireDamage: 0,
  };
}

export function getReactionBonus(healthDamage: number): number {
  // Divide before rounding to keep large saved damage totals precise.
  const divisor = PERCENT_DENOMINATOR / ELEMENTAL_REACTION_DAMAGE_PERCENT;
  return Math.max(ELEMENTAL_REACTION_MIN_DAMAGE, Math.round(healthDamage / divisor));
}

/** Bonus damage for Shatter, Frostfire, Rupture and Toxic Shock against this enemy. */
export function getControlReactionBonus(state: BattleSnapshot): number {
  return Math.max(
    ELEMENTAL_REACTION_MIN_DAMAGE,
    Math.round(state.enemyMaxHealth * REACTION_CONFIG.controlBonusFraction),
  );
}

type SetupReactionId = keyof typeof REACTION_CONFIG.setupHealthFraction;

export function hasReactionSetup(id: ReactionId): id is SetupReactionId {
  return id in REACTION_CONFIG.setupHealthFraction;
}

/** Stacks of the ingredient status this enemy needs before the reaction can trigger. */
export function getReactionSetupStacks(state: BattleSnapshot, id: SetupReactionId): number {
  const { enemyType } = state.currentEnemy;
  const toughness = enemyType === "boss" ? BOSS_HEALTH_MULTIPLIER : enemyType === "elite" ? ELITE_HP_MULTIPLIER : 1;
  return Math.max(1, Math.round((state.enemyMaxHealth / toughness) * REACTION_CONFIG.setupHealthFraction[id]));
}

const SETUP_STATUS = { frostfire: "burn", toxicShock: "poison", venomflash: "poison", bloodboil: "burn" } as const;

export function isReactionPrepared(state: BattleSnapshot, id: keyof typeof SETUP_STATUS): boolean {
  return state.enemyStatuses[SETUP_STATUS[id]] >= getReactionSetupStacks(state, id);
}

export function prepareCcReactions(state: BattleState, stat: "freeze" | "stun"): BattleState {
  const damage = getControlReactionBonus(state);
  return {
    ...state,
    reactions: {
      ...state.reactions,
      ...(stat === "freeze"
        ? { shatterDamage: damage, frostfireDamage: damage }
        : { ruptureDamage: damage, pendingToxicShock: isReactionPrepared(state, "toxicShock") ? damage : 0 }),
    },
  };
}

export function expireCcReactions<T extends BattleSnapshot>(state: T): T {
  const { reactions, enemyCC } = state;
  if (
    (enemyCC.freezeSkipTurns > 0 || (reactions.shatterDamage === 0 && reactions.frostfireDamage === 0)) &&
    (enemyCC.stunSkipTurns > 0 || reactions.ruptureDamage === 0)
  )
    return state;
  return {
    ...state,
    reactions: {
      ...reactions,
      ...(enemyCC.freezeSkipTurns <= 0 ? { shatterDamage: 0, frostfireDamage: 0 } : {}),
      ...(enemyCC.stunSkipTurns <= 0 ? { ruptureDamage: 0 } : {}),
    },
  };
}

export function recordNaturalPoisonTick(state: BattleState, damage: number): BattleState {
  if (damage <= 0) return state;
  const total = Math.min(Number.MAX_SAFE_INTEGER, state.reactions.naturalPoisonDamage + damage);
  return { ...state, reactions: { ...state.reactions, naturalPoisonDamage: total } };
}
