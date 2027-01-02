import {
  applyShatter,
  applyElementalReactionDamage,
  getAttackReactionPayoff,
  canInitiateElementalReaction,
  canShatter,
} from "./elemental-reactions";
import { readCombatFlag, resolveSecondaryAction } from "./action-context";
import { applyPotionMultiplier, scalePercent } from "./amount-helpers";
import type { BattleCard, BattleCardEffect } from "@/lib/game-data";
import { CRACKED_HALO_DAMAGE_BONUS, UNIQUE_GEAR_COMBAT } from "../game-constants";
import { addGoldWithCombatText } from "./player-rewards";
import { addEnemyStatus } from "./status-state";
import { emitDamageText, emitStatusText, reportEnemyMitigationLoss } from "./combat-text-events";
import { computeCardAttackPower, computeCardDamageToEnemy, kingbreakerArmorDamage } from "./damage-calc";
import { computeBaseDamage } from "./player-damage-base";
import { resolvePlayerHit } from "./hit-resolution";
import { applyQuenchTongs } from "./damage-status-riders";
import { tryDodgePlayerAttackPacket } from "./dodge";
import type { CardEffectResolutionContext } from "./effect-handlers/handler-types";
import { applyEncounterThorns } from "./encounter-trait-events";
import { resolvePendingBattleReactions } from "./enemy-attack-damage";
import { resolveFollowUpHit } from "./follow-up-hit-resolution";
import type { BattleState, CombatTextEvent } from "./types";
import { observeAttackPower } from "./resolution-observer";
import { isPlayerDefeated } from "./battle-outcome";
import { hasEnemyTrait } from "./encounter-trait-state";
import { recordEnemyAbilityActivation } from "./battle-metrics";

type DamageEffect = Extract<BattleCardEffect, { kind: "damage" }>;

interface AttackPacket {
  packet: DamageEffect;
  /** Opening joins a Physical hit or supplies a separate Physical follow-up. */
  physicalBonus: number;
  stunBonus: number;
  applyPartingCut: boolean;
}

// Builds an immutable candidate; dealDamageToEnemy commits its flag changes
// only after establishing a positive attack and passing Dodge.
function consumeAttackPacketFlags(state: BattleState, effect: DamageEffect): { state: BattleState } & AttackPacket {
  const convertToPoison = readCombatFlag(state, "nextHitPoison");
  const poisonPacket = convertToPoison ? { ...effect, damageType: "poison" as const } : effect;
  let damageState = convertToPoison ? { ...state, flags: { ...state.flags, nextHitPoison: false } } : state;

  // Predator's Focus grants Leech on the next damaging card. Consume the flag
  // here so dodge preserves it (early return above) while companion and
  // delayed pulses are ineligible through their action scope.
  const leechNext = readCombatFlag(damageState, "nextHitLeech");
  const packet = leechNext ? { ...poisonPacket, lifesteal: true as const } : poisonPacket;
  if (leechNext) {
    damageState = { ...damageState, flags: { ...damageState.flags, nextHitLeech: false } };
  }

  const stunBonus = packet.damageType === "stun" ? readCombatFlag(damageState, "nextStunAttackBonus") : 0;
  if (stunBonus > 0) {
    damageState = { ...damageState, flags: { ...damageState.flags, nextStunAttackBonus: 0 } };
  }

  const armedPhysicalBonus = readCombatFlag(damageState, "nextHitPhysicalBonus");
  let physicalBonus = 0;
  if (armedPhysicalBonus > 0) {
    physicalBonus = armedPhysicalBonus;
    damageState = {
      ...damageState,
      flags: { ...damageState.flags, nextHitPhysicalBonus: 0 },
    };
  }

  const applyPartingCut = packet.damageType === "physical" && readCombatFlag(damageState, "nextPhysicalDealsBleed");
  if (applyPartingCut) {
    damageState = { ...damageState, flags: { ...damageState.flags, nextPhysicalDealsBleed: false } };
  }
  return { state: damageState, packet, physicalBonus, stunBonus, applyPartingCut };
}

/** Shared immutable attack preparation; hosts retain their own admission and feedback. */
export function prepareAttackPacket(state: BattleState, effect: DamageEffect, companionBonus = 0) {
  const consumed = consumeAttackPacketFlags(state, effect);
  return {
    ...consumed,
    baseDamageBonus:
      companionBonus + consumed.stunBonus + (consumed.packet.damageType === "physical" ? consumed.physicalBonus : 0),
  };
}

function applyAttackPacketFollowUps(
  result: BattleState,
  damageType: Extract<BattleCardEffect, { kind: "damage" }>["damageType"],
  modifiedDamage: number,
  physicalBonus: number,
  viper: boolean,
  applyPartingCut: boolean,
  combatTexts: CombatTextEvent[],
): BattleState {
  if (viper && result.enemyHealth > 0) {
    const venomDamage = Math.round(modifiedDamage * UNIQUE_GEAR_COMBAT.viperDamageMultiplier);
    result = resolveFollowUpHit(
      result,
      { source: "player-follow-up", damageType: "poison", amount: venomDamage },
      combatTexts,
    );
    result = resolveFollowUpHit(
      result,
      { source: "player-follow-up", damageType: "bleed", amount: venomDamage },
      combatTexts,
    );
  }
  if (applyPartingCut && modifiedDamage > 0 && result.enemyHealth > 0) {
    const copiedDamage =
      result.talentEffects.partingCutDamagePercent > 0
        ? scalePercent(modifiedDamage, result.talentEffects.partingCutDamagePercent)
        : modifiedDamage;
    result = resolveFollowUpHit(
      result,
      { source: "talent-derived", damageType: "bleed", amount: copiedDamage },
      combatTexts,
    );
  }
  if (modifiedDamage > 0 && result.enemyHealth > 0 && damageType !== "physical" && physicalBonus > 0) {
    result = resolveFollowUpHit(
      result,
      { source: "player-follow-up", damageType: "physical", amount: physicalBonus },
      combatTexts,
    );
  }
  return result;
}

// Purge and later follow-ups both belong to the attack that triggered them.
function awardArcheryKill(state: BattleState, card: BattleCard, texts: CombatTextEvent[]) {
  if (
    state.enemyHealth > 0 ||
    isPlayerDefeated(state) ||
    !card.tags?.includes("archery") ||
    state.talentEffects.goldOnArcheryKill <= 0
  )
    return state;
  return resolvePendingBattleReactions(
    addGoldWithCombatText(state, state.talentEffects.goldOnArcheryKill, texts),
    texts,
  );
}

export function dealDamageToEnemy(
  state: BattleState,
  card: BattleCard,
  effect: Extract<BattleCardEffect, { kind: "damage" }>,
  combatTexts: CombatTextEvent[],
  context?: CardEffectResolutionContext,
) {
  if (state.enemyHealth <= 0 || state.playerHealth <= 0) return state;
  const { damageTypePool: _pool, ...resolvedEffect } = effect;
  // Attempt-scoped bonuses precede Dodge; next-hit bonuses are spent only on contact.
  const companionBonus = context?.companionAttackBonus?.amount ?? 0;
  if (context?.companionAttackBonus) context.companionAttackBonus.amount = 0;
  const consumed = prepareAttackPacket(state, resolvedEffect, companionBonus);
  const { packet, applyPartingCut } = consumed;
  const { baseDamageBonus } = consumed;
  const armorSuppliesDamage = kingbreakerArmorDamage(state, packet.damageType) > 0;
  if (
    !armorSuppliesDamage &&
    computeBaseDamage(consumed.state, packet, {
      card,
      bonus: baseDamageBonus,
      companionAttack: context?.origin === "companion",
    }) <= 0
  ) {
    observeAttackPower(state, packet, 0);
    return state;
  }
  if (context?.attackAttempted) context.attackAttempted.value = true;
  const dodged = tryDodgePlayerAttackPacket(state, combatTexts, context?.feedback);
  if (dodged) {
    const bleed = state.gearEffects.bleedOnEnemyDodge;
    if (bleed <= 0 || packet.damageType !== "bleed" || context?.origin === "companion") return dodged;
    const cut = addEnemyStatus(dodged, "bleed", bleed, { attackBuildup: false });
    emitStatusText(combatTexts, "enemy", "bleed", cut.enemyStatuses.bleed - dodged.enemyStatuses.bleed, {
      feedback: "secondary",
    });
    return cut;
  }

  if (context?.damageEffects) {
    // Echoes run in a secondary action. Capture the earned sequence bonus while it is still active.
    const sequenceBonus =
      card.tags?.includes("archery") && readCombatFlag(state, "archerySecondCardActive")
        ? state.talentEffects.archerySecondCardDamage
        : 0;
    // Resource-scaled packets recalculate the resource on replay; only their earned flat bonus is recorded.
    const baseAmount = packet.equalToBlock || packet.equalToArmor ? 0 : packet.amount;
    context.damageEffects.push({ ...packet, amount: baseAmount + sequenceBonus });
  }
  const reactionEligible = canInitiateElementalReaction(state, context);
  const shatter =
    reactionEligible &&
    canShatter(state, packet.damageType) &&
    computeCardAttackPower(consumed.state, packet, card, { ...context, baseDamageBonus }).damage > 0;
  const beforePurge = shatter ? applyShatter(consumed.state, combatTexts) : consumed.state;
  // Purge removes the defense before this hit can absorb into it. Its own
  // damage and retaliation may also end combat before mitigation starts.
  const damageState = resolvePendingBattleReactions(
    resolvePlayerHit(beforePurge, { source: "attack-purge" }, combatTexts),
    combatTexts,
  );
  if (damageState.enemyHealth <= 0 || isPlayerDefeated(damageState))
    return awardArcheryKill(damageState, card, combatTexts);

  if (state.observer) {
    const power = computeCardAttackPower(
      damageState,
      packet,
      card,
      { ...context, baseDamageBonus },
      false,
      beforePurge,
    ).damage;
    const armorBonus = kingbreakerArmorDamage(damageState, packet.damageType, context?.damageMultiplier);
    observeAttackPower(state, packet, power + armorBonus);
    const description = context?.descriptionDamage;
    const authored = description?.effect;
    const rulePower = (ruleState: BattleState, rulePacket: DamageEffect) =>
      computeCardAttackPower(ruleState, rulePacket, card, { ...context, baseDamageBonus }, false, beforePurge).damage +
      armorBonus;
    // A conditional operand is evaluated at this effect's actual ordered state.
    // Only its condition changes; prior hits, costs, preparations and rewards stay.
    if (authored?.damageTypeIfTargetFrozen === authored?.damageType && authored?.amountIfTargetFrozen !== undefined) {
      const ordinary = { ...damageState, enemyCC: { ...damageState.enemyCC, freezeSkipTurns: 0 } };
      const frozen = {
        ...damageState,
        enemyCC: {
          ...damageState.enemyCC,
          stunSkipTurns: 0,
          freezeSkipTurns: Math.max(1, damageState.enemyCC.freezeSkipTurns),
        },
      };
      state.observer.descriptionMagnitude?.(
        "amount",
        rulePower(ordinary, {
          ...packet,
          amount: applyPotionMultiplier(authored.amount, description!.potionMultiplier),
        }),
      );
      state.observer.descriptionMagnitude?.(
        "amountIfTargetFrozen",
        rulePower(frozen, {
          ...packet,
          amount: applyPotionMultiplier(authored.amountIfTargetFrozen, description!.potionMultiplier),
        }),
      );
    } else if (authored?.bonusIfTargetBleeding !== undefined) {
      const ordinary = { ...damageState, enemyStatuses: { ...damageState.enemyStatuses, bleed: 0 } };
      const bleeding = {
        ...damageState,
        enemyStatuses: { ...damageState.enemyStatuses, bleed: Math.max(1, damageState.enemyStatuses.bleed) },
      };
      const ordinaryPower = rulePower(ordinary, {
        ...packet,
        amount: applyPotionMultiplier(authored.amount, description!.potionMultiplier),
      });
      const bleedingPower = rulePower(bleeding, {
        ...packet,
        amount: applyPotionMultiplier(authored.amount + authored.bonusIfTargetBleeding, description!.potionMultiplier),
      });
      if (bleedingPower >= ordinaryPower) {
        state.observer.descriptionMagnitude?.("amount", ordinaryPower);
        state.observer.descriptionMagnitude?.("bonusIfTargetBleeding", bleedingPower - ordinaryPower);
      }
    } else if (packet.doubleIfEnemyBurning) {
      const ordinary = { ...damageState, enemyStatuses: { ...damageState.enemyStatuses, burn: 0 } };
      const burning = {
        ...damageState,
        enemyStatuses: { ...damageState.enemyStatuses, burn: Math.max(1, damageState.enemyStatuses.burn) },
      };
      state.observer.descriptionMagnitude?.("amount", rulePower(ordinary, packet));
      state.observer.descriptionMagnitude?.("conditionalAmount", rulePower(burning, packet));
    } else if (packet.doubleIfEnemyBleeding || packet.tripleIfEnemyNotBurning) {
      state.observer.descriptionMagnitude?.(
        "amount",
        rulePower(damageState, {
          ...packet,
          doubleIfEnemyBleeding: false,
          tripleIfEnemyNotBurning: false,
        }),
      );
      state.observer.descriptionMagnitude?.("conditionalAmount", power + armorBonus);
    }
    if (packet.damageType !== "physical" && consumed.physicalBonus > 0 && power + armorBonus > 0) {
      resolveSecondaryAction(damageState, "reward", (secondary) => {
        const followUp = { kind: "damage" as const, damageType: "physical" as const, amount: consumed.physicalBonus };
        observeAttackPower(
          state,
          followUp,
          computeCardAttackPower(secondary, followUp, undefined, undefined, false).damage,
        );
        return secondary;
      });
    }
  }

  // Resolve magnitude and defenses before riders, follow-up hits, then reactions.
  const haloHits = damageState.flags.crackedHaloAttackHitsThisTurn;
  const hasHalo =
    damageState.turnPhase === "player" &&
    (!damageState.action || damageState.action.source === "companion") &&
    hasEnemyTrait(damageState, "cracked-halo");
  const haloBonus = hasHalo && haloHits === 1 ? CRACKED_HALO_DAMAGE_BONUS : 0;
  const hitState =
    hasHalo && haloHits < 2
      ? { ...damageState, flags: { ...damageState.flags, crackedHaloAttackHitsThisTurn: haloHits + 1 } }
      : damageState;
  const { nextState, modifiedDamage, critical, bonusFreezeBuildup, blockAbsorbed } = computeCardDamageToEnemy(
    hitState,
    packet,
    card,
    {
      manaAtStart: hitState.mana,
      ...context,
      baseDamageBonus,
      enemyHitFlatBonus: haloBonus,
    },
    "random",
    beforePurge,
  );
  reportEnemyMitigationLoss(
    hitState,
    nextState,
    combatTexts,
    blockAbsorbed,
    modifiedDamage === 0 ? context?.feedback : undefined,
  );
  const spentFreeze = hitState.enemyStatuses.freeze - nextState.enemyStatuses.freeze;
  if (spentFreeze > 0) emitDamageText(combatTexts, "enemy", "freeze", spentFreeze, { impact: false });
  const viper =
    context?.origin === "played-card" &&
    packet.damageType === "physical" &&
    modifiedDamage > 0 &&
    damageState.gearEffects.dodgeReadiesVenomousHit > 0 &&
    damageState.uniqueGear.viperReady;
  const afterHalo = haloBonus > 0 ? recordEnemyAbilityActivation(nextState, "cracked-halo") : nextState;
  const afterViper = viper ? { ...afterHalo, uniqueGear: { ...afterHalo.uniqueGear, viperReady: false } } : afterHalo;
  let healthDamage = 0;
  let spentBleed = 0;
  let result = resolvePlayerHit(
    afterViper,
    {
      source: "card-attack",
      eligibility: beforePurge,
      card,
      effect: packet,
      resolvedDamage: modifiedDamage,
      bonusFreezeBuildup,
      blockAbsorbed,
      critical,
      origin: context?.origin,
      attackLeechBlock: context?.attackLeechBlock,
      ...(context?.feedback ? { feedback: context.feedback } : {}),
      ...(context?.forgeTriggers ? { forgeTriggers: context.forgeTriggers } : {}),
      onDamageDealt: (amount) => {
        healthDamage = amount;
        context?.onDamageDealt?.(amount);
      },
      onBleedDetonated: (stacks) => {
        spentBleed = stacks;
      },
    },
    combatTexts,
    resolvePendingBattleReactions,
  );
  if (isPlayerDefeated(result)) return result;
  if (packet.reduceNextHitOnContact && result.enemyHealth > 0)
    result = {
      ...result,
      flags: {
        ...result.flags,
        gutPunchReduction: Math.max(result.flags.gutPunchReduction, packet.reduceNextHitOnContact),
      },
    };
  const payoff = reactionEligible
    ? getAttackReactionPayoff(state, result, packet.damageType, healthDamage, shatter)
    : undefined;
  const froze =
    state.trinketEffects.tickBurnOnFreeze &&
    packet.damageType === "freeze" &&
    afterViper.enemyCC.freezeSkipTurns === 0 &&
    result.enemyCC.freezeSkipTurns > 0;
  result = applyAttackPacketFollowUps(
    result,
    packet.damageType,
    modifiedDamage,
    consumed.physicalBonus,
    viper,
    applyPartingCut,
    combatTexts,
  );
  result = resolvePendingBattleReactions(applyEncounterThorns(result, combatTexts), combatTexts);
  // The Quench tick keeps its stacks, so Frostfire still detonates all of the Burn.
  if (froze) result = resolvePendingBattleReactions(applyQuenchTongs(result, combatTexts), combatTexts);
  if (payoff) {
    result = resolvePendingBattleReactions(
      applyElementalReactionDamage(result, { ...payoff, spentBleed }, combatTexts),
      combatTexts,
    );
  }
  return awardArcheryKill(result, card, combatTexts);
}
