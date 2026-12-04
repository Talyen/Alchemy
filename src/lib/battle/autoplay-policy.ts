import { applyPersistentDamageReduction, scaleReceivedPlayerDamage } from "./damage-modifiers";
import { getEnemyTraitSet } from "./encounter-trait-state";
import { isCcControlled, isStunFreezeBuildupBlocked } from "./crowd-control-policy";
import { retainedPlayerBlock, poisonStacksLostToDecay } from "./status-helpers";
import { canDrawKeywordCard } from "./draw";
import { effectivePlayerHealingAmount, overflowBlockGain, phoenixFeatherRevivalHealth } from "./health-state";
import { scoreProjectedPayoffs } from "./reaction-score";
import { cardHealingAmount } from "./card-utility-resolution";
import { resolveConditionalCardDamage } from "./conditional-card-damage";
import type { BattleSnapshot } from "./types/state-types";
import {
  DAMAGE_TYPES,
  cardById,
  cardHasKeyword,
  visitBattleCardEffects,
  type BattleCard,
  type BattleCardEffect,
  type DamageType,
} from "@/lib/game-data";
import { HALF_DIVISOR, PERCENT_DENOMINATOR } from "@/lib/game-constants";
import { getPlayerDodgeChance } from "./dodge";
import { paceCombatMagnitude } from "./fight-pacing";
import {
  blockAmountWithForge,
  playerStatusDelta,
  getPlayerCleanseTargets,
  resistedEnemyStatusDelta,
} from "./status-state";
import { getEnemyPurgeTargets } from "./enemy-purge";
import { blockSpentOnHit, cardPotionMultiplier, halveRounded } from "./amount-helpers";
import { getAttackAmountWithForge, getForgeBonusForDamage } from "./player-damage-base";
import { computeAdditionalCardPayment, computeCardPayment } from "./card-cost-rules";
import { createCompanionActionCard } from "./companion-scaling";

import { AUTOPLAY_EFFECT_SCORE } from "./autoplay-weights";
import { nominalCardValue } from "./autoplay-draft-policy";
export { AUTOPLAY_EFFECT_SCORE } from "./autoplay-weights";

function scoreEffects(
  effects: readonly BattleCardEffect[],
  state: BattleSnapshot,
  manaAfterPayment: number,
  card?: BattleCard,
): number {
  let total = 0;
  for (const effect of effects) {
    total += scoreEffect(effect, state, manaAfterPayment, card);
  }
  return total;
}

function averageForgeBonus(state: BattleSnapshot, damageTypes: readonly DamageType[]): number {
  if (damageTypes.length === 0) return 0;
  let total = 0;
  for (const type of damageTypes) total += getForgeBonusForDamage(state, type);
  return total / damageTypes.length;
}

function scoreDamageBase(effect: Extract<BattleCardEffect, { kind: "damage" }>, state: BattleSnapshot): number {
  if (effect.damageTypeIfTargetFrozen || effect.bonusIfTargetBleeding !== undefined)
    effect = resolveConditionalCardDamage(effect, state.enemyCC.freezeSkipTurns > 0, state.enemyStatuses.bleed > 0);
  if (effect.damageFromThornsPaid)
    effect = { ...effect, amount: state.playerStatuses.thorns * (effect.damageFromThornsPaid === 2 ? 2 : 1) };
  if (effect.damageTypePool?.length) {
    const total = effect.damageTypePool.reduce(
      (sum, damageType) => sum + getAttackAmountWithForge(state, { ...effect, damageType }),
      0,
    );
    return total / effect.damageTypePool.length;
  }
  return getAttackAmountWithForge(state, effect);
}

function scoreDamageEffect(effect: Extract<BattleCardEffect, { kind: "damage" }>, state: BattleSnapshot): number {
  const burning = state.enemyStatuses.burn > 0;
  const bleeding = state.enemyStatuses.bleed > 0;
  const bonus =
    Number(effect.doubleIfEnemyBleeding === true && bleeding) +
    Number(effect.doubleIfEnemyBurning === true && burning) +
    (effect.tripleIfEnemyNotBurning === true && !burning ? 2 : 0);
  return scoreDamageBase(effect, state) * (1 + bonus);
}

function playerStatusAmount(
  effect: Extract<BattleCardEffect, { kind: "player-status" }>,
  state: BattleSnapshot,
): number {
  if (effect.ifAbsent && state.playerStatuses[effect.status] > 0) return 0;
  if (effect.convertCurrentMana !== undefined) return state.mana * effect.convertCurrentMana;
  if (effect.perManaCrystal !== undefined)
    return (effect.addManaCrystalScaling ? effect.amount : 0) + state.maxMana * effect.perManaCrystal;
  return effect.amount;
}

function playerStatusDefense(
  effect: Extract<BattleCardEffect, { kind: "player-status" }>,
  state: BattleSnapshot,
): number {
  const amount = playerStatusAmount(effect, state);
  function defenseFor(status: typeof effect.status) {
    if (status === "armor") return amount;
    if (status !== "block" || amount <= 0) return 0;
    const block = paceCombatMagnitude(state, blockAmountWithForge(state, amount), "player");
    return playerStatusDelta(state, "block", block);
  }
  if (!effect.statusPool) return defenseFor(effect.status);
  return effect.statusPool.reduce((sum, status) => sum + defenseFor(status), 0) / effect.statusPool.length;
}

function activeCompanionEffects(state: BattleSnapshot): BattleCardEffect[] {
  return state.activeCompanion ? createCompanionActionCard(state, state.activeCompanion).effects : [];
}

function scoreEffect(
  effect: BattleCardEffect,
  state: BattleSnapshot,
  manaAfterPayment: number,
  card?: BattleCard,
): number {
  switch (effect.kind) {
    case "damage":
      return scoreDamageEffect(effect, state);
    case "random-damage": {
      const pool = effect.damageTypePool?.length ? effect.damageTypePool : DAMAGE_TYPES;
      return (effect.minAmount + effect.maxAmount) / 2 + averageForgeBonus(state, pool);
    }
    case "player-status":
      return playerStatusDefense(effect, state) * AUTOPLAY_EFFECT_SCORE.defense;
    case "heal": {
      const base = card ? cardHealingAmount(state, card, effect, cardPotionMultiplier(state, card)) : effect.amount;
      const amount = effectivePlayerHealingAmount(state, base);
      const restored = Math.min(amount, Math.max(0, state.playerMaxHealth - state.playerHealth));
      const block = playerStatusDelta(state, "block", overflowBlockGain(state, amount - restored));
      return restored + block * AUTOPLAY_EFFECT_SCORE.defense;
    }
    case "remove-harmful-status": {
      const targets = getPlayerCleanseTargets(state.playerStatuses, effect.removeAll ? Infinity : (effect.amount ?? 0));
      return targets.length * AUTOPLAY_EFFECT_SCORE.cleanse;
    }
    case "chance":
      return (
        effect.probability * scoreEffects(effect.successEffects, state, manaAfterPayment, card) +
        (1 - effect.probability) * scoreEffects(effect.failureEffects, state, manaAfterPayment, card)
      );
    case "repeat-over-turns":
      return effect.remainingTurns * scoreEffects(effect.effects, state, manaAfterPayment, card);
    case "draw-cards":
      return Math.min(effect.amount, state.deck.length + state.discard.length) * AUTOPLAY_EFFECT_SCORE.draw;
    case "random-draw": {
      const available = state.deck.length + state.discard.length;
      if (available <= effect.minAmount) return available * AUTOPLAY_EFFECT_SCORE.draw;
      const last = Math.min(effect.maxAmount, available);
      const uncappedSum = ((last - effect.minAmount + 1) * (effect.minAmount + last)) / 2;
      const cappedSum = (effect.maxAmount - last) * last;
      return ((uncappedSum + cappedSum) / (effect.maxAmount - effect.minAmount + 1)) * AUTOPLAY_EFFECT_SCORE.draw;
    }
    case "restore-mana":
      return (
        Math.min(effect.amount, effect.allowOverflow ? effect.amount : Math.max(0, state.maxMana - manaAfterPayment)) *
        AUTOPLAY_EFFECT_SCORE.mana
      );
    case "gain-max-mana":
      return effect.amount * AUTOPLAY_EFFECT_SCORE.mana;
    case "summon-companion":
      return AUTOPLAY_EFFECT_SCORE.summon;
    case "companion-action":
      return effect.amount * scoreEffects(activeCompanionEffects(state), state, manaAfterPayment);
    case "multiply-enemy-status": {
      if ((effect.status === "freeze" || effect.status === "stun") && isStunFreezeBuildupBlocked(state.enemyCC))
        return 0;
      const current = state.enemyStatuses[effect.status] ?? 0;
      // Mirror the live pipeline's nearest-integer rounding so close picks agree.
      return resistedEnemyStatusDelta(state, effect.status, Math.round((effect.factor - 1) * current));
    }
    case "remove-enemy-armor":
      if (effect.ifEnemyFrozen && state.enemyCC.freezeSkipTurns <= 0) return 0;
      return effect.halve
        ? state.enemyMitigation.armor - halveRounded(state.enemyMitigation.armor)
        : effect.removeAll
          ? state.enemyMitigation.armor
          : Math.min(effect.amount ?? 0, state.enemyMitigation.armor);
    case "next-hit-crit":
      return state.flags.nextHitCrit ? 0 : AUTOPLAY_EFFECT_SCORE.criticalHit;
    case "next-hit-leech":
      return 0;
    case "play-next-card-twice":
      return state.flags.playNextCardTwice ? 0 : AUTOPLAY_EFFECT_SCORE.repeatCard;
    case "wish":
      return effect.companionIfAbsent && state.activeCompanion ? 0 : effect.amount * AUTOPLAY_EFFECT_SCORE.wish;
    case "remove-player-status":
      return state.playerStatuses[effect.status] > 0 ? AUTOPLAY_EFFECT_SCORE.cleanse : 0;
    case "cleanse-player-status-to-damage":
      // Scored after preceding effects by the ordered attack projection.
      return 0;
    case "remove-enemy-block":
      return Math.min(effect.amount, state.enemyMitigation.block);
    case "halve-next-enemy-attack":
      return state.reactions.weakenNextAttack ? 0 : 1;
    case "weaken-next-hit":
      return Math.max(0, effect.amount - state.flags.gutPunchReduction) * AUTOPLAY_EFFECT_SCORE.defense;
    case "keep-block":
      return state.playerStatuses.block - retainedPlayerBlock(state, manaAfterPayment);
    case "prevent-stun-or-freeze": {
      if (state.flags.preventStunOrFreeze) return 0;
      const traits = getEnemyTraitSet(state);
      const threatened =
        traits.has("chilling") ||
        traits.has("concussive") ||
        traits.has("winter-wolf") ||
        state.currentEnemy.abilityIds.some((id) => {
          const ability = cardById[id];
          return ability && (cardHasKeyword(ability, "stun") || cardHasKeyword(ability, "freeze"));
        });
      return threatened ? AUTOPLAY_EFFECT_SCORE.cleanse : 0;
    }
    case "trap-enemy-attack":
      return isCcControlled(state.enemyCC) ? 0 : effect.amount * 0.6;
    case "preserve-enemy-poison":
      return state.flags.preserveEnemyPoison ? 0 : poisonStacksLostToDecay(state);
    case "transfer-burn":
      return state.playerStatuses.burn * 2;
    case "heal-from-cleansed-bleed": {
      const bleed = state.playerStatuses.bleed;
      return bleed + Math.min(bleed * effect.amount, Math.max(0, state.playerMaxHealth - state.playerHealth));
    }
    case "heal-after-damage":
      return (effect.amount - state.flags.balmHealing) * 0.55;
    case "reserve-mana":
      return (
        Math.max(0, Math.min(effect.amount, manaAfterPayment) - state.flags.reserveMana) *
        AUTOPLAY_EFFECT_SCORE.mana *
        0.5
      );
    case "choose-discard-card":
      return state.discard.some((card) => cardHasKeyword(card, effect.keyword)) ? AUTOPLAY_EFFECT_SCORE.draw : 0;
    case "draw-keyword-card":
      return canDrawKeywordCard(state, effect.keyword) ? AUTOPLAY_EFFECT_SCORE.draw : 0;
    case "purge-enemy":
      return getEnemyPurgeTargets(state, effect.amount).length;
    case "spend-card-resource":
      return effect.resource === "crystal" ? -(effect.amount ?? 0) * AUTOPLAY_EFFECT_SCORE.mana : 0;
    case "lose-mana":
    case "lose-max-mana":
    case "gain-gold":
    case "self-damage":
    case "lose-health":
    case "next-hit-poison":
    case "next-archery-free":
      return 0;
    case "dodge-next-attack":
      return state.playerHealth <= state.playerMaxHealth / HALF_DIVISOR ? additionalDodgeChance(effect, state) : 0;
  }
}

function additionalDodgeChance(
  effect: Extract<BattleCardEffect, { kind: "dodge-next-attack" }>,
  state: BattleSnapshot,
): number {
  if (state.flags.dodgeNextAttack) return 0;
  const existing = Math.max(getPlayerDodgeChance(state), state.flags.dodgeNextAttackChance) / PERCENT_DENOMINATOR;
  return Math.max(0, (effect.probability ?? 1) - existing);
}

type ImmediateAccumulator = (total: number, effect: BattleCardEffect, state: BattleSnapshot) => number;

// Immediate estimates expand Chance and current Companion actions, but exclude
// delayed effects. Keep each branch's addition order stable for tied card picks.
function sumImmediateEffects(
  effects: readonly BattleCardEffect[],
  state: BattleSnapshot,
  accumulate: ImmediateAccumulator,
): number {
  let total = 0;
  for (const [index, effect] of effects.entries()) {
    if (effect.kind === "chance") {
      total += effect.probability * sumImmediateEffects(effect.successEffects, state, accumulate);
      total += (1 - effect.probability) * sumImmediateEffects(effect.failureEffects, state, accumulate);
      continue;
    }
    if (effect.kind === "companion-action") {
      total += effect.amount * sumImmediateEffects(activeCompanionEffects(state), state, accumulate);
      continue;
    }
    total = accumulate(total, effect, state);
    if (index === effects.length - 1) break;
    if (effect.kind === "player-status" && effect.status === "block" && !effect.statusPool) {
      const block = state.playerStatuses.block + playerStatusDefense(effect, state);
      state = { ...state, playerStatuses: { ...state.playerStatuses, block } };
    } else if (effect.kind === "damage" && effect.spendBlock && effect.equalToBlock) {
      const block =
        state.playerStatuses.block - blockSpentOnHit(state.playerStatuses.block, effect.equalToBlockPercent);
      state = { ...state, playerStatuses: { ...state.playerStatuses, block } };
    }
  }
  return total;
}

function accumulateDamage(total: number, effect: BattleCardEffect, state: BattleSnapshot): number {
  if (effect.kind === "random-damage") {
    const pool = effect.damageTypePool?.length ? effect.damageTypePool : DAMAGE_TYPES;
    return total + (effect.minAmount + effect.maxAmount) / 2 + averageForgeBonus(state, pool);
  }
  return effect.kind === "damage" || effect.kind === "cleanse-player-status-to-damage"
    ? total + scoreEffect(effect, state, state.mana)
    : total;
}

function accumulateDefense(total: number, effect: BattleCardEffect, state: BattleSnapshot, card: BattleCard): number {
  if (effect.kind === "player-status") {
    if (effect.status === "phoenixFeather" && state.playerStatuses.phoenixFeather === 0) return total + effect.amount;
    return total + playerStatusDefense(effect, state);
  }
  if (effect.kind === "damage") {
    const reduction = Math.max(0, (effect.reduceNextHitOnContact ?? 0) - state.flags.gutPunchReduction);
    const spent =
      effect.spendBlock && effect.equalToBlock
        ? blockSpentOnHit(state.playerStatuses.block, effect.equalToBlockPercent)
        : 0;
    return total + reduction - spent;
  }
  if (effect.kind === "transfer-burn")
    return total + (state.playerStatuses.burn > 0 ? AUTOPLAY_EFFECT_SCORE.cleanse : 0);
  if (
    effect.kind === "heal" ||
    effect.kind === "remove-harmful-status" ||
    effect.kind === "remove-player-status" ||
    effect.kind === "heal-from-cleansed-bleed" ||
    effect.kind === "prevent-stun-or-freeze" ||
    effect.kind === "weaken-next-hit" ||
    effect.kind === "halve-next-enemy-attack"
  )
    return total + scoreEffect(effect, state, state.mana, card);
  if (effect.kind === "cleanse-player-status-to-damage")
    return total + (state.playerStatuses[effect.status] > 0 ? AUTOPLAY_EFFECT_SCORE.cleanse : 0);
  return effect.kind === "dodge-next-attack" ? total + additionalDodgeChance(effect, state) : total;
}

function withPaidThorns(
  state: BattleSnapshot,
  additional: ReturnType<typeof computeAdditionalCardPayment>,
): BattleSnapshot {
  return additional?.resource === "thorns" && state.playerStatuses.thorns !== additional.amount
    ? { ...state, playerStatuses: { ...state.playerStatuses, thorns: additional.amount } }
    : state;
}

export function getImmediateDamage(card: BattleCard, state?: BattleSnapshot): number {
  return state
    ? sumImmediateEffects(
        card.effects,
        withPaidThorns(state, computeAdditionalCardPayment(state, card)),
        accumulateDamage,
      ) + scoreProjectedPayoffs(card, state, "card")
    : nominalCardValue(card.effects).damage;
}

export function getImmediateDefense(card: BattleCard, state?: BattleSnapshot): number {
  if (!state) return nominalCardValue(card.effects).defense;
  return sumImmediateEffects(card.effects, state, (total, effect, current) => {
    if (effect.kind === "keep-block") {
      const remainingMana = current.mana - computeCardPayment(current, card).manaCost;
      return total + scoreEffect(effect, current, remainingMana);
    }
    return accumulateDefense(total, effect, current, card);
  });
}

export function getEffectiveDamageScore(card: BattleCard, state: BattleSnapshot): number {
  const { manaCost, blockCost, additional } = computeCardPayment(state, card);
  const paid =
    blockCost > 0
      ? {
          ...state,
          playerStatuses: { ...state.playerStatuses, block: Math.max(0, state.playerStatuses.block - blockCost) },
        }
      : state;
  const manaAfterPayment = state.mana - manaCost;
  return (
    scoreEffects(card.effects, withPaidThorns(paid, additional), manaAfterPayment, card) +
    scoreProjectedPayoffs(card, paid, "both", state.mana, manaAfterPayment)
  );
}

export function pickHighestScoring(
  playable: Array<{ card: BattleCard; index: number }>,
  scoreOf: (card: BattleCard) => number,
): { card: BattleCard; index: number } | null {
  const first = playable[0];
  if (!first) return null;
  let best = first;
  let bestScore = scoreOf(best.card);
  for (let i = 1; i < playable.length; i += 1) {
    const candidate = playable[i];
    if (!candidate) continue;
    const score = scoreOf(candidate.card);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

interface SelfCostOutcome {
  health: number;
  phoenixFeather: boolean;
}

/** Conservatively ignore healing and mitigation, but spend death prevention once in effect order. */
function selfCostOutcomes(
  effects: readonly BattleCardEffect[],
  outcomes: SelfCostOutcome[],
  revivedHealth: number,
  state: BattleSnapshot,
): SelfCostOutcome[] {
  for (const effect of effects) {
    if (effect.kind === "lose-health" || effect.kind === "self-damage") {
      // Ignore temporary defenses: another effect or copy may spend those first.
      const cost =
        effect.kind === "lose-health"
          ? effect.amount
          : applyPersistentDamageReduction(
              state,
              scaleReceivedPlayerDamage(effect.amount, state.talentEffects, effect.damageType),
              effect.damageType,
            );
      outcomes = outcomes.map((outcome) => {
        if (outcome.health <= 0 || cost <= 0) return outcome;
        if (cost >= outcome.health && outcome.phoenixFeather) {
          return { health: revivedHealth, phoenixFeather: false };
        }
        return { ...outcome, health: Math.max(0, outcome.health - cost) };
      });
    } else if (effect.kind === "chance") {
      const branches = [
        ...(effect.probability > 0 ? selfCostOutcomes(effect.successEffects, outcomes, revivedHealth, state) : []),
        ...(effect.probability < 1 ? selfCostOutcomes(effect.failureEffects, outcomes, revivedHealth, state) : []),
      ];
      // At most two meaningful worst cases: Feather retained or already spent.
      let withoutFeather: number | undefined;
      let withFeather: number | undefined;
      for (const branch of branches) {
        if (branch.phoenixFeather) withFeather = Math.min(withFeather ?? Infinity, branch.health);
        else withoutFeather = Math.min(withoutFeather ?? Infinity, branch.health);
      }
      outcomes = [];
      if (withoutFeather !== undefined) outcomes.push({ health: withoutFeather, phoenixFeather: false });
      if (withFeather !== undefined) outcomes.push({ health: withFeather, phoenixFeather: true });
    }
  }
  return outcomes;
}

export function hasPotentialLethalSelfCost(card: BattleCard, state: BattleSnapshot): boolean {
  // Feather revival ends Death's Door protection before any remaining costs.
  if (!state.deathsDoorUsed || (state.deathsDoorActive && state.playerStatuses.phoenixFeather <= 0)) return false;
  if (!visitBattleCardEffects(card.effects, (effect) => effect.kind === "lose-health" || effect.kind === "self-damage"))
    return false;
  const revivedHealth = phoenixFeatherRevivalHealth(state.playerMaxHealth);
  const first = selfCostOutcomes(
    card.effects,
    [{ health: state.playerHealth, phoenixFeather: state.playerStatuses.phoenixFeather > 0 }],
    revivedHealth,
    state,
  );
  if (first.some((outcome) => outcome.health <= 0)) return true;

  const talents = state.talentEffects;
  const hasRepeatChance =
    talents.burnCardPlayTwiceChance > 0 ||
    talents.freezeCardPlayTwiceChance > 0 ||
    talents.natureCardPlayTwiceChance > 0 ||
    talents.poisonCardPlayTwiceChance > 0 ||
    talents.stunCardPlayTwiceChance > 0 ||
    talents.wishCardPlayTwiceChance > 0;
  const mayRepeat =
    state.flags.playNextCardTwice ||
    (hasRepeatChance &&
      ((talents.burnCardPlayTwiceChance > 0 && cardHasKeyword(card, "burn")) ||
        (talents.freezeCardPlayTwiceChance > 0 && cardHasKeyword(card, "freeze")) ||
        (talents.natureCardPlayTwiceChance > 0 && cardHasKeyword(card, "nature")) ||
        (talents.poisonCardPlayTwiceChance > 0 && cardHasKeyword(card, "poison")) ||
        (talents.stunCardPlayTwiceChance > 0 && cardHasKeyword(card, "stun")) ||
        (talents.wishCardPlayTwiceChance > 0 && cardHasKeyword(card, "wish"))));
  return (
    mayRepeat && selfCostOutcomes(card.effects, first, revivedHealth, state).some((outcome) => outcome.health <= 0)
  );
}
