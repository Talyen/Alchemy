import { rollBattleChance } from "./chance-roll";
import {
  applyBleedDamageDraw,
  applyBurnDamageDraw,
  applyElementalDamageManaRestore,
  applyHitHealth,
  reportEnemyHitDamage,
} from "./player-hit-core";
import type { CardHitRequest, HitFacts, HitRequest } from "./player-hit-core";
import { BLACKFLETCH_EXECUTE_HEALTH_PERCENT, PERCENT_DENOMINATOR } from "../game-constants";
import {
  addGoldWithCombatText,
  addPlayerStatusWithCombatText,
  applyHitEpilogue,
  removeHarmfulPlayerStatuses,
} from "./player-rewards";
import { halveRounded } from "./amount-helpers";
import { computeReflectedHolyDamageToEnemy } from "./damage-calc";
import { applyDamageStatuses, applyPoisonTalentRiders } from "./damage-status-riders";
import { detonateEnemyStatuses } from "./dot-resolve";
import {
  resolveFollowUpHit,
  resolvePoisonBleedFollowUp,
  tryPoisonStunProc,
  tryTalentTypedHit,
} from "./follow-up-hit-resolution";
import { applyCardHitReactions } from "./card-hit-reactions";
import { applyHolyDamageRiders, applyNatureDamageRiders } from "./elemental-hit-reactions";
import { decayArmorAfterDamage } from "./status-helpers";
import { addForgeToPlayer, applyIronGuardReward } from "./status-player";
import type { BattleState, CombatTextEvent } from "./types";
import { applyPurgeGearRewards, purgeEnemyBenefits } from "./enemy-purge";
import { drawKeywordCard } from "./draw";
import { isPlayerDefeated } from "./battle-outcome";

type SettleHitReactions = (state: BattleState, combatTexts: CombatTextEvent[]) => BattleState;

/** Direct player hits have explicit recipes; shallow sources never re-enter card reactions. */
export function resolvePlayerHit(
  state: BattleState,
  request: HitRequest,
  combatTexts: CombatTextEvent[],
  settleReactions?: SettleHitReactions,
): BattleState {
  switch (request.source) {
    case "card-attack":
      return resolveCardHit(state, request, combatTexts, settleReactions);
    case "player-follow-up":
    case "talent-fixed":
    case "talent-derived":
      return resolveFollowUpHit(state, request, combatTexts);
    case "reflected-holy":
      return resolveReflectedHolyHit(state, request.blockLost, combatTexts);
    case "attack-purge":
      return resolveAttackPurgeHit(state, combatTexts);
  }
}

function resolveReflectedHolyHit(state: BattleState, blockLost: number, combatTexts: CombatTextEvent[]): BattleState {
  const { state: mitigated, remainingDamage } = computeReflectedHolyDamageToEnemy(state, blockLost);
  if (remainingDamage <= 0) return mitigated;
  // Capture statuses before damage riders can modify them so status-conditional
  // kill rewards (e.g. healOnBurnEnemyDefeated) evaluate against the pre-hit state,
  // matching the defensive pattern used in applyEnemyDotDamage.
  const preDamageStatuses = mitigated.enemyStatuses;
  const { state: damaged, facts } = applyHitHealth(mitigated, remainingDamage, state);
  let nextState = decayArmorAfterDamage(damaged, remainingDamage, "enemy", combatTexts);
  reportEnemyHitDamage(facts, "holy", combatTexts);
  nextState = applyDamageStatuses(
    nextState,
    { kind: "damage", damageType: "holy", amount: remainingDamage },
    remainingDamage,
    combatTexts,
    facts.previousHealth,
  );
  nextState = applyHolyDamageRiders(nextState, undefined, facts, combatTexts);
  nextState = applyElementalDamageManaRestore(nextState, "holy", facts.healthDamage, combatTexts);
  return applyHitEpilogue(
    nextState,
    facts.previousHealth,
    facts.enemyWasAlive,
    combatTexts,
    preDamageStatuses,
    state.playerStatuses.forge >= 5,
  );
}

function applyArcheryDetonate(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (state.gearEffects.archeryDetonateBleedPoison <= 0 || state.enemyHealth <= 0) return state;
  if (state.enemyHealth * PERCENT_DENOMINATOR >= state.enemyMaxHealth * BLACKFLETCH_EXECUTE_HEALTH_PERCENT)
    return state;
  return detonateEnemyStatuses(
    state,
    ["bleed", "poison"],
    combatTexts,
    "remaining-ticks",
    (current, damage, texts, healthDamage) =>
      tryPoisonStunProc(
        applyPoisonTalentRiders(current, healthDamage, texts, resolvePoisonBleedFollowUp),
        damage,
        texts,
      ),
  );
}

function resolveAttackPurgeHit(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (state.gearEffects.attackPurgeOncePerTurn <= 0 || state.uniqueGear.wardbreakerPurgeUsed || state.enemyHealth <= 0)
    return state;
  const purged = purgeEnemyBenefits(state, 1, combatTexts);
  if (purged.removed === 0) return state;
  const marked = { ...purged.state, uniqueGear: { ...purged.state.uniqueGear, wardbreakerPurgeUsed: true } };
  return applyPurgeGearRewards(marked, purged.removed, combatTexts);
}

function applyCardArcheryReactions(
  nextState: BattleState,
  request: CardHitRequest,
  facts: HitFacts,
  combatTexts: CombatTextEvent[],
): BattleState {
  const { resolvedDamage } = facts;
  if (!request.card.tags?.includes("archery") || resolvedDamage <= 0 || nextState.enemyHealth <= 0) {
    return nextState;
  }
  nextState = tryTalentTypedHit(
    nextState,
    facts.eligibility.talentEffects.archeryBleedDamageChance,
    "bleed",
    resolvedDamage,
    combatTexts,
  );
  nextState = applyArcheryDetonate(nextState, combatTexts);
  return nextState;
}

function resolveCardHit(
  state: BattleState,
  request: CardHitRequest,
  combatTexts: CombatTextEvent[],
  settleReactions?: SettleHitReactions,
): BattleState {
  request = { ...request, forgeTriggers: request.forgeTriggers ?? new Set<string>() };
  const { card, effect, resolvedDamage: modifiedDamage, blockAbsorbed = 0, onDamageDealt } = request;
  const companionAttack = request.origin === "companion";
  const eligibility = state;
  // Eligibility precedes purge, but Health facts describe the target after purge.
  const purged = resolveAttackPurgeHit(state, combatTexts);
  const prePurgeState = settleReactions?.(purged, combatTexts) ?? purged;
  if (prePurgeState.enemyHealth <= 0 || isPlayerDefeated(prePurgeState)) return prePurgeState;
  const hit = applyHitHealth(prePurgeState, modifiedDamage, eligibility, request.critical ?? false);
  const facts = hit.facts;
  const { previousHealth } = facts;
  onDamageDealt?.(facts.healthDamage);
  let nextState =
    effect.goldOnKill && facts.enemyWasAlive && hit.state.enemyHealth <= 0
      ? addGoldWithCombatText(hit.state, effect.goldOnKill, combatTexts)
      : hit.state;
  if (
    card?.tags?.includes("archery") &&
    !companionAttack &&
    modifiedDamage > 0 &&
    state.talentEffects.archeryDamageBonus > 0 &&
    !nextState.flags.piercingShotUsedThisTurn
  ) {
    nextState = { ...nextState, flags: { ...nextState.flags, piercingShotUsedThisTurn: true } };
  }
  nextState = applyIronGuardReward(nextState, effect.damageType, facts.healthDamage, combatTexts);
  if (effect.damageType === "bleed") nextState = applyBleedDamageDraw(nextState, facts.healthDamage, combatTexts);
  if (effect.damageType === "burn") nextState = applyBurnDamageDraw(nextState, facts.healthDamage, combatTexts);

  if (
    !companionAttack &&
    eligibility.gearEffects.thornsFromBlockedArchery > 0 &&
    card.tags?.includes("archery") &&
    blockAbsorbed > 0 &&
    !isPlayerDefeated(nextState)
  ) {
    nextState = addPlayerStatusWithCombatText(nextState, "thorns", halveRounded(blockAbsorbed), combatTexts);
  }

  if (isPlayerDefeated(nextState)) {
    // Bloodrush can invoke an Emergency Wish whose retaliation is fatal.
    // Retain feedback for the landed hit without starting its later riders.
    nextState = decayArmorAfterDamage(nextState, modifiedDamage, "enemy", combatTexts);
    reportEnemyHitDamage(facts, effect.damageType, combatTexts, request.feedback);
    return nextState;
  }

  nextState = decayArmorAfterDamage(nextState, modifiedDamage, "enemy", combatTexts);

  nextState = applyCardHitReactions(nextState, request, facts, combatTexts);
  if (isPlayerDefeated(nextState)) {
    reportEnemyHitDamage(facts, effect.damageType, combatTexts, request.feedback);
    return nextState;
  }
  nextState = applyCardArcheryReactions(nextState, request, facts, combatTexts);
  if (isPlayerDefeated(nextState)) {
    reportEnemyHitDamage(facts, effect.damageType, combatTexts, request.feedback);
    return nextState;
  }
  if (
    facts.critical &&
    modifiedDamage > 0 &&
    nextState.gearEffects.archeryCritDrawsCompanion > 0 &&
    card.tags?.includes("archery")
  ) {
    nextState = drawKeywordCard(nextState, "companion", { combatTexts });
  }
  if (effect.damageType === "holy") {
    if (
      !companionAttack &&
      eligibility.gearEffects.holyHitCleanseAtFullHealth > 0 &&
      eligibility.playerHealth === eligibility.playerMaxHealth &&
      facts.healthDamage > 0 &&
      !isPlayerDefeated(nextState)
    ) {
      nextState = removeHarmfulPlayerStatuses(nextState, 1, combatTexts);
    }
    nextState = applyHolyDamageRiders(
      nextState,
      card,
      facts,
      combatTexts,
      !companionAttack,
      request.forgeTriggers,
      effect.lifesteal === true,
      request.attackLeechBlock,
    );
  } else if (effect.damageType === "nature") {
    nextState = applyNatureDamageRiders(
      nextState,
      facts,
      combatTexts,
      effect.lifesteal === true,
      request.attackLeechBlock,
    );
  }

  nextState = applyElementalDamageManaRestore(nextState, effect.damageType, facts.healthDamage, combatTexts);

  reportEnemyHitDamage(facts, effect.damageType, combatTexts, request.feedback);

  if (
    modifiedDamage > 0 &&
    eligibility.enemyCC.freezeSkipTurns > 0 &&
    effect.damageType === "physical" &&
    state.talentEffects.forgeOnPhysicalVsFrozen > 0 &&
    !request.forgeTriggers?.has("icebreaker")
  ) {
    request.forgeTriggers?.add("icebreaker");
    if (rollBattleChance(state.talentEffects.forgeOnPhysicalVsFrozenChance, nextState))
      nextState = addForgeToPlayer(nextState, state.talentEffects.forgeOnPhysicalVsFrozen, combatTexts);
  }

  nextState = applyHitEpilogue(
    nextState,
    previousHealth,
    facts.enemyWasAlive,
    combatTexts,
    undefined,
    prePurgeState.playerStatuses.forge >= 5,
  );
  return nextState;
}
