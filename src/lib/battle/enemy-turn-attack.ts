import { applyCardEffects } from "./effect-handlers";
import { resolveSecondaryAction } from "./action-context";
import { resolveBattleSequence } from "./battle-sequence";
import { resolvePendingBattleReactions } from "./enemy-attack-damage";
import {
  enemyAbilityDealsDamage,
  getEnemyAbilityCard,
  isEnemyAbilityCard,
  type BattleCard,
  type EnemyAbilityEffect,
} from "@/lib/game-data";
import { getBattleRng, pickRandom, rollChance } from "@/lib/rng";
import { halveRounded } from "./amount-helpers";
import { recordEnemyAbilityUse, recordEnemyAttackAction } from "./battle-metrics";
import { applyEnemyHealingWithCombatText } from "./enemy-healing";
import { emitStatusText, emitDamageText, mergeCombatText, emitMultiplyText } from "./combat-text-events";
import { createEnemyAbilityContext, type EnemyAbilityContext } from "./enemy-ability-damage";
import { applyAbilityDamage } from "./enemy-ability-damage";
import { applyAbilityFollowups } from "./enemy-ability-followups";
import { addEnemyMitigationWithCombatText } from "./encounter-trait-health-threshold";
import { scaleByRoomMultiplier } from "./amount-helpers";
import { removePlayerArmor } from "./status-helpers";
import { preventPlayerStunOrFreeze, resolvePlayerCrowdControlTriggers } from "./status-cc";
import { applyArmorLossAttackRetaliation } from "./player-defensive-reactions";
import type { BattleState, CombatTextEvent } from "./types";
import { isStunFreezeBuildupBlocked } from "./crowd-control-policy";
import { addEnemyStatus, setPlayerStatus } from "./status-state";
import { getBattleOutcome } from "./battle-outcome";
import { writeCombatFlag as setFlag } from "./action-context";
import { hasEnemyTrait } from "./encounter-trait-state";

interface AbilityResolution extends EnemyAbilityContext {
  card: BattleCard;
  armedTraps: ReadonlySet<BattleState["pendingTurnStartEffects"][number]>;
}

function applyEnemyEffect(
  state: BattleState,
  effect: EnemyAbilityEffect,
  context: AbilityResolution,
  combatTexts: CombatTextEvent[],
): BattleState {
  if (state.observer)
    return state.observer.effect(context.card, effect, () => resolveEnemyEffect(state, effect, context, combatTexts));
  return resolveEnemyEffect(state, effect, context, combatTexts);
}

function resolveEnemyEffect(
  state: BattleState,
  effect: EnemyAbilityEffect,
  context: AbilityResolution,
  combatTexts: CombatTextEvent[],
): BattleState {
  if (getBattleOutcome(state) !== null) return state;
  switch (effect.kind) {
    case "chance": {
      const success = rollChance(effect.probability, getBattleRng(state));
      state.observer?.branch(effect, success);
      const effects = success ? effect.successEffects : effect.failureEffects;
      return resolveBattleSequence(
        state,
        effects,
        combatTexts,
        (next, nested) => applyEnemyEffect(next, nested, context, combatTexts),
        { kind: "each-step", settle: resolvePendingBattleReactions },
        "either-defeated",
      );
    }
    case "damage": {
      const traps = state.pendingTurnStartEffects.filter((pulse) => context.armedTraps.has(pulse));
      if (traps.length > 0) {
        state = {
          ...state,
          pendingTurnStartEffects: state.pendingTurnStartEffects.filter((pulse) => !context.armedTraps.has(pulse)),
        };
        state = resolveSecondaryAction(state, "delayed-card", (current) => {
          for (const trap of traps) {
            if (getBattleOutcome(current) !== null) break;
            current = applyCardEffects(
              current,
              {
                id: "poison-trap",
                title: "Poison Trap",
                art: "",
                descriptionLines: [],
                cost: 0,
                ...trap.sourceCard,
                effects: trap.effects,
              },
              combatTexts,
              { manaAtStart: current.mana, origin: "triggered-card" },
            );
          }
          return current;
        });
      }
      return getBattleOutcome(state) === null ? applyAbilityDamage(state, effect, context, combatTexts) : state;
    }
    case "heal":
      return applyEnemyHealingWithCombatText(state, scaleByRoomMultiplier(state, effect.amount), combatTexts);
    case "player-status": {
      const amount = scaleByRoomMultiplier(state, effect.amount);
      if (effect.status !== "thorns")
        return addEnemyMitigationWithCombatText(state, effect.status, amount, combatTexts);
      emitStatusText(combatTexts, "enemy", "thorns", amount);
      return addEnemyStatus(state, "thorns", amount);
    }
    case "remove-enemy-armor": {
      const remainingArmor = effect.halve ? halveRounded(state.playerStatuses.armor) : 0;
      const amount = effect.halve
        ? state.playerStatuses.armor - remainingArmor
        : effect.removeAll
          ? state.playerStatuses.armor
          : Math.min(state.playerStatuses.armor, scaleByRoomMultiplier(state, effect.amount ?? 0));
      if (amount <= 0) return state;
      emitDamageText(combatTexts, "player", "armor", amount, { impact: false });
      const removed = removePlayerArmor(state, amount, combatTexts);
      return applyArmorLossAttackRetaliation(removed, amount, combatTexts);
    }
    case "multiply-enemy-status": {
      if (isStunFreezeBuildupBlocked(state.playerCC)) {
        if (state.playerCC.cooldown > 0) {
          mergeCombatText(combatTexts, {
            target: "player",
            kind: "notice",
            stat: "freeze",
            signal: "immune",
            text: "Immune to Freeze",
          });
        }
        return state;
      }
      const amount = Math.round(state.playerStatuses.freeze * effect.factor);
      const prevented = amount > state.playerStatuses.freeze && preventPlayerStunOrFreeze(state, "freeze", combatTexts);
      if (prevented) return prevented;
      const nextState = setPlayerStatus(state, "freeze", amount);
      const added = amount - state.playerStatuses.freeze;
      if (added > 0) emitMultiplyText(combatTexts, "player", "freeze", added);
      return resolvePlayerCrowdControlTriggers(nextState, combatTexts);
    }
  }
}

export function applyEnemyAbility(state: BattleState, card: BattleCard, combatTexts: CombatTextEvent[]): BattleState {
  if (!isEnemyAbilityCard(card)) throw new Error(`Unsupported enemy ability: ${card.id}`);
  if (getBattleOutcome(state) !== null) return state;
  const damaging = enemyAbilityDealsDamage(card);
  const armedTraps = new Set(state.pendingTurnStartEffects.filter((pulse) => pulse.trigger === "enemy-attack"));
  const context = { ...createEnemyAbilityContext(state, damaging), card, armedTraps };
  let nextState = recordEnemyAbilityUse({ ...state, lastEnemyAbilityId: card.id }, card.id);
  if (damaging) nextState = recordEnemyAttackAction(nextState);
  if (damaging) nextState = setFlag(nextState, "enemyAttackDamageReduction", 0);
  nextState = resolveBattleSequence(
    nextState,
    card.effects,
    combatTexts,
    (next, effect) => applyEnemyEffect(next, effect, context, combatTexts),
    { kind: "each-step", settle: resolvePendingBattleReactions },
    "either-defeated",
  );
  if (!damaging || getBattleOutcome(nextState) !== null) return nextState;
  if (context.attackReduction > 0 && !hasEnemyTrait(nextState, "cowardly"))
    nextState = setFlag(
      nextState,
      "enemyAttackDamageReduction",
      Math.max(nextState.flags.enemyAttackDamageReduction, context.attackReduction),
    );
  return resolvePendingBattleReactions(applyAbilityFollowups(nextState, context, combatTexts), combatTexts);
}

export function processEnemyAbility(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (getBattleOutcome(state) !== null) return state;
  const candidates =
    state.lastEnemyAbilityId === null
      ? state.currentEnemy.abilityIds
      : state.currentEnemy.abilityIds.filter((id) => id !== state.lastEnemyAbilityId);
  if (candidates.length === 0) throw new Error(`Enemy has no available ability: ${state.currentEnemy.id}`);
  const id = pickRandom(candidates, getBattleRng(state));
  if (!id) throw new Error(`Enemy has no available ability: ${state.currentEnemy.id}`);
  return applyEnemyAbility(state, getEnemyAbilityCard(id), combatTexts);
}
