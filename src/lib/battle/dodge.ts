import {
  ENEMY_DODGE_CHANCE_PERCENT,
  HALF_DIVISOR,
  LABYRINTH_MODIFIER_CONFIG,
  MAX_PLAYER_DODGE_CHANCE_PERCENT,
  PLAYER_DODGE_CHANCE_PERCENT,
  STATUS_CONFIG,
  UNIQUE_GEAR_COMBAT,
} from "../game-constants";
import { clamp } from "../math";
import { isCcControlled } from "./crowd-control-policy";
import { countConsumedCards } from "./card-classification";
import { emitNoticeText } from "./combat-text-events";
import { getBattleRng, rollPercent } from "@/lib/rng";
import type { BattleSnapshot, BattleState, CombatTextEvent } from "./types";
import { hasEncounterBenefit, hasEnemyTrait } from "./encounter-trait-state";

export function getPlayerDodgeChance(state: BattleSnapshot): number {
  let chance =
    PLAYER_DODGE_CHANCE_PERCENT +
    state.gearEffects.dodgeChance +
    state.talentEffects.dodgeChance +
    state.dodgeChanceFromDamage;
  if (state.gearEffects.dodgePerConsumedCard > 0) {
    chance += state.gearEffects.dodgePerConsumedCard * countConsumedCards(state.exhausted);
  }
  if (state.mana > 0) chance += state.trinketEffects.dodgeChanceWithMana;
  if (state.playerStatuses.block === 0) chance += state.talentEffects.dodgeChanceWithoutBlock;
  if (hasEncounterBenefit(state, "elusive")) chance += LABYRINTH_MODIFIER_CONFIG.playerDodgeBonusPercent;
  if (state.gearEffects.archeryDodgeAndDraw > 0 && state.uniqueGear.wrenflightActive)
    chance += UNIQUE_GEAR_COMBAT.wrenflightDodgeChancePercent;
  if (state.playerHealth < state.playerMaxHealth / HALF_DIVISOR) {
    chance += state.talentEffects.dodgeChanceBelowHalfHealth + state.gearEffects.dodgeChanceBelowHalfHealth;
  }
  return clamp(chance, 0, MAX_PLAYER_DODGE_CHANCE_PERCENT);
}

export function tryDodgeEnemyAttackPacket(
  state: BattleState,
  combatTexts: CombatTextEvent[],
  canDodge: boolean,
): { state: BattleState; dodged: boolean } {
  if (!canDodge || isCcControlled(state.playerCC)) return { state, dodged: false };

  const guaranteed = state.flags.dodgeNextAttack;
  // Spend preparations before rewards can legitimately arm a new attempt.
  const attempted =
    guaranteed || state.flags.dodgeNextAttackChance > 0
      ? { ...state, flags: { ...state.flags, dodgeNextAttack: false, dodgeNextAttackChance: 0, decoyCompanion: false } }
      : state;

  const dodged =
    guaranteed ||
    rollPercent(Math.max(getPlayerDodgeChance(state), state.flags.dodgeNextAttackChance), getBattleRng(state), "dodge");
  if (!dodged) return { state: attempted, dodged: false };
  emitNoticeText(combatTexts, "player", "dodge", STATUS_CONFIG.DODGE_NOTICE);
  return {
    state: { ...attempted, playerDodgeCount: state.playerDodgeCount + 1, dodgeChanceFromDamage: 0 },
    dodged: true,
  };
}

function enemyCanDodge(state: BattleState): boolean {
  if (isCcControlled(state.enemyCC)) return false;
  return !(
    state.enemyStatuses.poison > 0 &&
    (state.gearEffects.poisonedAttacksPierce > 0 || state.talentEffects.poisonPreventsEnemyDodge)
  );
}

export function tryDodgePlayerAttackPacket(
  state: BattleState,
  combatTexts: CombatTextEvent[],
  feedback?: CombatTextEvent["feedback"],
): BattleState | null {
  if (!enemyCanDodge(state)) return null;
  const chance =
    ENEMY_DODGE_CHANCE_PERCENT +
    (hasEnemyTrait(state, "elusive-foe") ? LABYRINTH_MODIFIER_CONFIG.enemyDodgeBonusPercent : 0);
  if (!rollPercent(chance, getBattleRng(state), "dodge")) return null;
  emitNoticeText(combatTexts, "enemy", "dodge", STATUS_CONFIG.DODGE_NOTICE, feedback ? { feedback } : {});
  return state;
}
