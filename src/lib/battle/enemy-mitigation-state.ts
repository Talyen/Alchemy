import type { BattleState, EnemyMitigation } from "./types";
import type { DamageType } from "@/lib/game-data";
import { BATTLE_CONFIG, MIN_ARMOR_AMOUNT } from "../game-constants";
import { hasEnemyTrait } from "./encounter-trait-state";

export function addEnemyMitigation(state: BattleState, field: keyof EnemyMitigation, delta: number): BattleState {
  // Signed deltas also pay costs, including Shield Bash's Block payment.
  if (delta === 0) return state;
  return {
    ...state,
    enemyMitigation: {
      ...state.enemyMitigation,
      [field]: state.enemyMitigation[field] + delta,
    },
  };
}

function stripEnemyMitigation(state: BattleState, field: keyof EnemyMitigation): BattleState {
  if (state.enemyMitigation[field] <= 0) return state;
  return { ...state, enemyMitigation: { ...state.enemyMitigation, [field]: 0 } };
}

export function stripEnemyArmor(state: BattleState): BattleState {
  return stripEnemyMitigation(state, "armor");
}

export function stripEnemyBlock(state: BattleState): BattleState {
  return stripEnemyMitigation(state, "block");
}

export function absorbEnemyBlock(state: BattleState, damage: number, blockBypass = 0, blockDamageMultiplier = 1) {
  const availableBlock = Math.max(0, state.enemyMitigation.block - blockBypass);
  const blockSpent = Math.min(damage * blockDamageMultiplier, availableBlock);
  const blockAbsorbed = Math.round(blockSpent / blockDamageMultiplier);
  return {
    state: blockSpent > 0 ? addEnemyMitigation(state, "block", -blockSpent) : state,
    remainingDamage: Math.max(0, damage - blockAbsorbed),
    blockAbsorbed,
  };
}

export function enemyArmorAgainst(state: BattleState, damageType: DamageType, ignoredArmor = 0): number {
  return damageType === "physical" || damageType === "stun"
    ? Math.max(0, state.enemyMitigation.armor - ignoredArmor)
    : 0;
}

export function reduceEnemyArmor(state: BattleState, delta: number): BattleState {
  if (delta <= 0 || state.enemyMitigation.armor <= 0) return state;
  return {
    ...state,
    enemyMitigation: {
      ...state.enemyMitigation,
      armor: Math.max(0, state.enemyMitigation.armor - delta),
    },
  };
}

export function applySunderingArmorRemoval(state: BattleState, damageType: DamageType): BattleState {
  return enemyArmorAgainst(state, damageType) > 0
    ? reduceEnemyArmor(state, state.trinketEffects.sunderingArmorPiercing)
    : state;
}

export function mitigateDamageToEnemy(state: BattleState, damageType: DamageType, damage: number) {
  const blocked = absorbEnemyBlock(state, damage);
  const sundered = applySunderingArmorRemoval(blocked.state, damageType);
  return {
    state: sundered,
    remainingDamage: Math.max(0, blocked.remainingDamage - enemyArmorAgainst(sundered, damageType)),
    blockAbsorbed: blocked.blockAbsorbed,
  };
}

export function decayEnemyArmor(state: BattleState): BattleState {
  if (state.enemyMitigation.armor <= MIN_ARMOR_AMOUNT || hasEnemyTrait(state, "unbreakable")) {
    return state;
  }
  return reduceEnemyArmor(state, BATTLE_CONFIG.ARMOR_DECAY_AMOUNT);
}

export const EMPTY_ENEMY_MITIGATION: Readonly<EnemyMitigation> = Object.freeze({ armor: 0, forge: 0, block: 0 });
