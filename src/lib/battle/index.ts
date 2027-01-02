export * from "./battle-setup";
export { nominalCardValue } from "./autoplay-draft-policy";
export { resolveBattleStart } from "./battle-start";
export {
  getEffectiveDamageScore,
  getImmediateDamage,
  getImmediateDefense,
  hasPotentialLethalSelfCost,
  pickHighestScoring,
} from "./autoplay-policy";
export { getBattleCardPlayTarget, isAttackCard } from "./card-classification";
export { getBattleCardAnimationTarget } from "./card-animation-target";
export { computeCardPayment } from "./card-cost-rules";
export { canPlayCard, type CardPlayOptions } from "./card-play";
export { canMergeCombatText, mergeCombatText } from "./combat-text-events";
export { processCompanionTurnStart } from "./companion";
export { getBattleCompanionDamageModifiers } from "./companion-scaling";
export { getRunCompanionDescriptionLines, type RunCompanionInspectionState } from "./run-companion-inspection";
export { applyCardEffects } from "./effect-handlers";
export {
  getActiveCcKeyword,
  isCcControlled,
  isStunFreezeBuildupBlocked,
  type ActiveCcKeyword,
} from "./crowd-control-policy";
export { getCcBuildupProgress } from "./status-cc";
export { tickEnemyStatuses, tickPlayerStatuses } from "./status-ticks";
export type * from "./types/state-types";
export { battleSnapshot } from "./battle-snapshot";
// Barrel surface: only symbols consumed through the barrel live here.
// Internal callers import mechanics from their domain owners, never the type boundary.
export { addEnemyStatus, addPlayerStatus } from "./status-state";
export { applyPlayerCombatDamage } from "./health-state";
export {
  getBattleOutcome,
  getBattleOutcomeForSettlement,
  isPlayerDefeated,
  type BattleOutcome,
} from "./battle-outcome";
export { resolveBattleAction, resolveBattleCard, resolveBattleWish, resolveBattleTurn } from "./battle-actions";
export { restoreDiscardChoice } from "./wish";

export { createUniqueGearBattleState } from "./unique-gear-state";

export type { BattleTurnFrame, ResolvedBattleTurn } from "./enemy-turn";

export { getEncounterEnemyAbility, getEncounterEnemyTrait, type EnemyDescriptionContext } from "./enemy-description";

export { getBattleCardDescriptionInspection, getBattleCompanionDescriptionLines } from "./card-damage-inspection";

export {
  createElementalReactionState,
  expireCcReactions,
  getControlReactionBonus,
  getReactionBonus,
  getReactionSetupStacks,
  hasReactionSetup,
} from "./elemental-reaction-state";
export { REACTION_DEFINITIONS, type ReactionId } from "./reaction-definitions";
export { getReadyReaction } from "./reaction-readiness";
export { REACTION_RULES } from "./reaction-rules";
