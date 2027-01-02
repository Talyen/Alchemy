import { rollBattleChance } from "./chance-roll";
import { HALF_DIVISOR } from "../game-constants";
import type { BattleCardEffect } from "@/lib/game-data";
import type { CardHitRequest, HitFacts } from "./player-hit-core";
import { applyEmberforgedPayout } from "./bonus-effects";
import { applyDamageStatuses } from "./damage-status-riders";
import { detonateEnemyStatuses } from "./dot-resolve";
import {
  applyTalentHitConversions,
  resolveFollowUpHit,
  resolvePoisonBleedFollowUp,
  tryPoisonStunProc,
} from "./follow-up-hit-resolution";
import { applyLeechHitHealing } from "./stun-leech-resolution";
import type { BattleState, CombatTextEvent } from "./types";
import { isPlayerDefeated } from "./battle-outcome";

function applyBurnDamageRiders(
  state: BattleState,
  modifiedDamage: number,
  combatTexts: CombatTextEvent[],
  enemyWasBurningBefore: boolean,
  forgeTriggers?: Set<string>,
): BattleState {
  const canAward = !enemyWasBurningBefore && !forgeTriggers?.has("emberforged");
  if (canAward) forgeTriggers?.add("emberforged");
  const nextState = canAward ? applyEmberforgedPayout(state, combatTexts, false) : state;
  if (nextState.enemyHealth > 0 && rollBattleChance(state.talentEffects.burnStunChance, nextState)) {
    return resolveFollowUpHit(
      nextState,
      { source: "talent-derived", damageType: "stun", amount: modifiedDamage },
      combatTexts,
    );
  }
  return nextState;
}

function applyForgeStunRider(
  state: BattleState,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  combatTexts: CombatTextEvent[],
  forgeBeforeHit: number,
) {
  if (
    state.enemyHealth <= 0 ||
    state.flags.obsidianHammerUsedThisTurn ||
    effect.damageType !== "physical" ||
    state.trinketEffects.forgeStunThreshold <= 0 ||
    forgeBeforeHit < state.trinketEffects.forgeStunThreshold
  )
    return state;

  return resolveFollowUpHit(
    { ...state, flags: { ...state.flags, obsidianHammerUsedThisTurn: true } },
    { source: "talent-fixed", damageType: "stun", amount: state.trinketEffects.forgeStunAmount },
    combatTexts,
  );
}

export function applyCardHitReactions(
  nextState: BattleState,
  request: CardHitRequest,
  facts: HitFacts,
  combatTexts: CombatTextEvent[],
): BattleState {
  const { effect } = request;
  const { previousHealth, eligibility, resolvedDamage: modifiedDamage } = facts;
  const enemyWasBurningBefore = eligibility.enemyStatuses.burn > 0;
  if (effect.damageType === "physical" || effect.damageType === "bleed") {
    nextState = applyTalentHitConversions(nextState, effect.damageType, modifiedDamage, combatTexts);
  }
  if (isPlayerDefeated(nextState)) return nextState;
  nextState = applyDamageStatuses(nextState, effect, modifiedDamage, combatTexts, previousHealth, {
    cardLeech: request.origin !== "companion",
    heroAttack: request.origin !== "companion",
    attackLeechBlock: request.attackLeechBlock,
    eligibility,
    critical: facts.critical,
    forgeBeforeHit: eligibility.playerStatuses.forge,
    forgeTriggers: request.forgeTriggers,
    deferQuench: true,
    bonusFreezeBuildup: request.bonusFreezeBuildup ?? 0,
    extraPoisonBuildup:
      request.origin !== "companion" && eligibility.enemyStatuses.bleed > 0
        ? eligibility.trinketEffects.cardPoisonBuildupAgainstBleeding
        : 0,
    onPoisonBleedConversion: resolvePoisonBleedFollowUp,
  });
  if (isPlayerDefeated(nextState)) return nextState;
  if (effect.detonateAllBurn) {
    nextState = detonateEnemyStatuses(nextState, ["burn"], combatTexts);
  }
  if (effect.detonateAllBleed) {
    request.onBleedDetonated?.(nextState.enemyStatuses.bleed);
    nextState = detonateEnemyStatuses(nextState, ["bleed"], combatTexts);
  }
  if (isPlayerDefeated(nextState)) return nextState;
  if (modifiedDamage > 0 && nextState.enemyHealth > 0)
    nextState = applyForgeStunRider(nextState, effect, combatTexts, facts.eligibility.playerStatuses.forge);
  if (effect.damageType === "physical" && modifiedDamage > 0 && nextState.enemyHealth > 0) {
    const stunChance = nextState.talentEffects.physicalStunChance + nextState.gearEffects.physicalStunChance;
    if (rollBattleChance(stunChance, nextState)) {
      nextState = resolveFollowUpHit(
        nextState,
        { source: "talent-derived", damageType: "stun", amount: modifiedDamage },
        combatTexts,
      );
    }
  }
  if (effect.damageType === "poison") {
    nextState = tryPoisonStunProc(nextState, modifiedDamage, combatTexts);
  }

  if (effect.damageType === "burn" && modifiedDamage > 0) {
    nextState = applyBurnDamageRiders(
      nextState,
      modifiedDamage,
      combatTexts,
      enemyWasBurningBefore,
      request.forgeTriggers,
    );
  }

  const cardHealing = request.origin === "played-card" || request.origin === "triggered-card";
  const companionAttack = request.origin === "companion";
  if (
    effect.lifesteal ||
    (effect.damageType === "physical" &&
      !companionAttack &&
      eligibility.playerHealth < eligibility.playerMaxHealth / HALF_DIVISOR &&
      eligibility.gearEffects.physicalLeechBelowHalfHealth > 0)
  ) {
    nextState = applyLeechHitHealing(
      nextState,
      effect.damageType === "poison" ? facts.healthDamage : modifiedDamage,
      combatTexts,
      cardHealing && !!effect.lifesteal,
      request.attackLeechBlock,
    );
  }

  return nextState;
}
