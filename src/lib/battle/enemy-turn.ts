import { resolvePendingBattleReactions } from "./enemy-attack-damage";
import { getActiveCcKeyword, isCcControlled } from "./crowd-control-policy";
import { createBattleEventRecorder } from "./battle-event-recorder";
import { battleSnapshot } from "./battle-snapshot";
import { hasEncounterBenefit } from "./encounter-trait-state";
import type { BattleResolutionContext } from "./types";
import { processCompanionTurnStart } from "./companion";
import { deliverPendingHandCards, refillEmptyDrawPile } from "./draw";
import { applyHealingWithCombatText } from "./player-rewards";
import { halveRounded } from "./amount-helpers";
import { resolveFollowUpHit } from "./follow-up-hit-resolution";
import { LABYRINTH_MODIFIER_CONFIG } from "../game-constants";
import { tickEnemyStatuses, tickPlayerStatuses } from "./status-ticks";
import { resolvePlayerCrowdControlTriggers } from "./status-cc";
import type { BattleState, BattleSnapshot, CombatTextEvent, CompanionActionCue } from "./types";
import { getBattleOutcome, isPlayerDefeated } from "./battle-outcome";
import { processEnemyAbility } from "./enemy-turn-attack";
import { processEnemyRegeneration, processEnemyTraits } from "./enemy-turn-traits";
import { processEncounterTraitActionDamage, processEncounterTraitActionStart } from "./encounter-trait-events";
import {
  advanceToPlayerTurn,
  type PlayerTurnTransitionOptions,
  reducePlayerSkipTurns,
  reduceSkipTurns,
  resetEnemyTurnState,
  resolveDeathsDoorGraceExpiry,
} from "./player-turn-transition";

interface EndPlayerTurnResolutionBase<State extends BattleSnapshot> {
  state: State;
  combatTexts: CombatTextEvent[];
  playerTurnSkipped: boolean;
  enemyTurnStartCombatTexts: CombatTextEvent[];
  enemyResolutionCombatTexts: CombatTextEvent[];
  enemyPerformedAbility: boolean;
  afterAbilityState?: State;
}

export type EndPlayerTurnResolution<State extends BattleSnapshot = BattleState> =
  | (EndPlayerTurnResolutionBase<State> & { kind: "haste" })
  | (EndPlayerTurnResolutionBase<State> & { kind: "skipped" | "standard"; enemyTurnStartState: State });

function finalizePlayerTurn(state: BattleState, combatTexts: CombatTextEvent[], options?: PlayerTurnTransitionOptions) {
  if (getBattleOutcome(state) !== null) {
    return { state, combatTexts, playerTurnSkipped: false };
  }
  const finalState = advanceToPlayerTurn(state, combatTexts, options);
  return { state: finalState, combatTexts, playerTurnSkipped: isCcControlled(finalState.playerCC) };
}

function prepareTurnHandoff(state: BattleState, manaAtTurnEnd: number): BattleState {
  return deliverPendingHandCards(
    refillEmptyDrawPile({
      ...state,
      turnPhase: "enemy",
      flags: { ...state.flags, darkRecoveryMana: manaAtTurnEnd === 0 ? state.talentEffects.manaAfterEmptyTurn : 0 },
      hand: [],
      discard: [...state.discard, ...state.hand],
    }),
  );
}

function resolveHasteTurn(state: BattleState, manaAtTurnEnd: number) {
  const combatTexts: CombatTextEvent[] = [];
  const nextState = {
    ...state,
    playerStatuses: { ...state.playerStatuses, haste: Math.max(0, state.playerStatuses.haste - 1) },
  };
  return {
    kind: "haste" as const,
    ...finalizePlayerTurn(nextState, combatTexts, { hasteTurn: true, manaAtTurnEnd }),
    enemyTurnStartCombatTexts: [] as CombatTextEvent[],
    enemyResolutionCombatTexts: [] as CombatTextEvent[],
    enemyPerformedAbility: false,
  };
}

function resolveEnemyPostTickResolution(
  state: BattleState,
  texts: CombatTextEvent[],
  skipped: boolean,
): { state: BattleState; skipped: boolean; afterAbilityState?: BattleState; frozenSkip?: boolean } {
  let nextState = processEnemyTraits(processEncounterTraitActionStart(state, texts), texts);
  if (getBattleOutcome(nextState) !== null) return { state: nextState, skipped };
  // Turn-start retaliation can control the enemy before it selects an ability.
  skipped ||= isCcControlled(nextState.enemyCC);
  const frozenSkip = skipped && getActiveCcKeyword(nextState.enemyCC) === "freeze";
  let afterAbilityState: BattleState | undefined;
  if (!skipped) {
    nextState = processEnemyAbility(nextState, texts);
    afterAbilityState = nextState;
    if (getBattleOutcome(nextState) !== null) return { state: nextState, skipped, afterAbilityState };
  } else {
    nextState = reduceSkipTurns(nextState, texts);
  }
  nextState = resolvePendingBattleReactions(resolvePlayerCrowdControlTriggers(nextState, texts), texts);
  if (getBattleOutcome(nextState) !== null) {
    return afterAbilityState ? { state: nextState, skipped, afterAbilityState } : { state: nextState, skipped };
  }
  if (!skipped) {
    nextState = processEncounterTraitActionDamage(nextState, texts);
    if (isPlayerDefeated(nextState)) {
      return afterAbilityState ? { state: nextState, skipped, afterAbilityState } : { state: nextState, skipped };
    }
  }
  nextState = processEnemyRegeneration(resolveDeathsDoorGraceExpiry(nextState, texts), texts);
  if (nextState.reactions.healingReductionTurns > 0)
    nextState = {
      ...nextState,
      reactions: { ...nextState.reactions, healingReductionTurns: nextState.reactions.healingReductionTurns - 1 },
    };
  return { state: nextState, skipped, ...(afterAbilityState ? { afterAbilityState } : {}), frozenSkip };
}

function resolveEnemyTurn(
  state: BattleState,
  manaAtTurnEnd: number,
  maxManaAtTurnEnd: number,
): Exclude<EndPlayerTurnResolution, { kind: "haste" }> {
  const skippedAtStart = isCcControlled(state.enemyCC);
  const enemyTurnStartCombatTexts: CombatTextEvent[] = [];
  const enemyTurnStartState = tickEnemyStatuses(state, enemyTurnStartCombatTexts);
  const enemyResolutionCombatTexts: CombatTextEvent[] = [];

  if (getBattleOutcome(enemyTurnStartState) !== null) {
    return {
      kind: skippedAtStart ? "skipped" : "standard",
      ...finalizePlayerTurn(
        resolveDeathsDoorGraceExpiry(enemyTurnStartState, enemyTurnStartCombatTexts),
        enemyTurnStartCombatTexts,
      ),
      enemyTurnStartState,
      enemyTurnStartCombatTexts,
      enemyResolutionCombatTexts,
      enemyPerformedAbility: false,
    };
  }

  // Status ticks can trigger control; choose the action only after ticking once.
  const skipped = skippedAtStart || isCcControlled(enemyTurnStartState.enemyCC);
  const result = resolveEnemyPostTickResolution(enemyTurnStartState, enemyResolutionCombatTexts, skipped);
  let expired = result.state;
  if (state.pendingTurnStartEffects.length && expired.pendingTurnStartEffects.length) {
    const kept = expired.pendingTurnStartEffects.filter(
      (pulse) => pulse.trigger !== "enemy-attack" || !state.pendingTurnStartEffects.includes(pulse),
    );
    if (kept.length !== expired.pendingTurnStartEffects.length) expired = { ...expired, pendingTurnStartEffects: kept };
  }
  // Playback consumes the phase batches, so next-turn rewards must also join
  // the final phase rather than existing only in the combined engine result.
  const finalized = finalizePlayerTurn(expired, enemyResolutionCombatTexts, {
    manaAtTurnEnd,
    maxManaAtTurnEnd,
    enemyImmunityStarted: result.skipped && expired.enemyCC.cooldown > 0,
    frozenEnemySkipMana: result.frozenSkip ? state.gearEffects.manaAfterFrozenEnemySkip : 0,
  });
  return {
    kind: result.skipped ? "skipped" : "standard",
    ...finalized,
    combatTexts: [...enemyTurnStartCombatTexts, ...finalized.combatTexts],
    enemyTurnStartState,
    enemyTurnStartCombatTexts,
    enemyResolutionCombatTexts,
    enemyPerformedAbility: result.afterAbilityState !== undefined,
    ...(result.afterAbilityState ? { afterAbilityState: result.afterAbilityState } : {}),
  };
}

export function endPlayerTurn(state: BattleState): EndPlayerTurnResolution {
  const endingTexts: CombatTextEvent[] = [];
  let next = state;
  if (hasEncounterBenefit(state, "restorative") && getBattleOutcome(state) === null) {
    next = applyHealingWithCombatText(next, LABYRINTH_MODIFIER_CONFIG.healingPerTurn, endingTexts);
  }
  if (state.gearEffects.turnEndFreezeFromMana > 0 && state.mana > 0 && getBattleOutcome(next) === null) {
    next = resolveFollowUpHit(
      next,
      { source: "player-follow-up", damageType: "freeze", amount: halveRounded(state.mana) },
      endingTexts,
    );
  }
  const settled = resolvePendingBattleReactions(next, endingTexts);
  // Give the hero a chance to respond to incoming damage over time before passing control.
  const afterPlayerTurn = settled.playerStatuses.haste > 0 ? settled : tickPlayerStatuses(settled, endingTexts);
  if (getBattleOutcome(afterPlayerTurn) !== null) {
    return {
      kind: "standard" as const,
      state: afterPlayerTurn,
      combatTexts: endingTexts,
      playerTurnSkipped: false,
      enemyTurnStartState: afterPlayerTurn,
      enemyTurnStartCombatTexts: endingTexts,
      enemyResolutionCombatTexts: [],
      enemyPerformedAbility: false,
    };
  }
  const turnEndedState = reducePlayerSkipTurns(afterPlayerTurn);
  const nextState = prepareTurnHandoff(turnEndedState, state.mana);

  if (turnEndedState.playerStatuses.haste > 0) {
    const result = resolveHasteTurn(nextState, state.mana);
    return { ...result, combatTexts: [...endingTexts, ...result.combatTexts] };
  }

  const result = resolveEnemyTurn(resetEnemyTurnState(nextState), state.mana, state.maxMana);
  return {
    ...result,
    combatTexts: [...endingTexts, ...result.combatTexts],
    enemyTurnStartCombatTexts: [...endingTexts, ...result.enemyTurnStartCombatTexts],
  };
}

export interface BattleTurnFrame {
  before: BattleSnapshot;
  turn: EndPlayerTurnResolution<BattleSnapshot>;
  companion: {
    id: string;
    texts: CombatTextEvent[];
    state: BattleSnapshot;
    actions?: CompanionActionCue[];
    drawnCardUids?: number[];
  } | null;
  companionActions?: CompanionActionCue[];
  drawnCardUids?: number[];
}

export interface ResolvedBattleTurn {
  state: BattleSnapshot;
  frames: BattleTurnFrame[];
}

function snapshotTurn(turn: EndPlayerTurnResolution): EndPlayerTurnResolution<BattleSnapshot> {
  const { afterAbilityState, ...result } = turn;
  const state = battleSnapshot(turn.state);
  const afterAbility = afterAbilityState ? { afterAbilityState: battleSnapshot(afterAbilityState) } : {};
  return result.kind === "haste"
    ? { ...result, state, ...afterAbility }
    : { ...result, state, enemyTurnStartState: battleSnapshot(result.enemyTurnStartState), ...afterAbility };
}

/** Resolve until input is possible again; presentation never advances combat or draws RNG. */
export function resolveTurnSequence(
  snapshot: BattleSnapshot,
  context: BattleResolutionContext,
  maxTurns = Infinity,
  frames?: BattleTurnFrame[],
): { state: BattleSnapshot; turns: number } {
  let state: BattleState = { ...snapshot, ...context };
  let turns = 0;
  // Balance fights have a round budget, including forced skips. Live commands
  // omit it and continue until player input is possible or combat ends.
  while (getBattleOutcome(state) === null && turns < maxTurns) {
    const before = state;
    const turnRecorder = frames && createBattleEventRecorder(context);
    const turn = endPlayerTurn(turnRecorder ? { ...state, ...turnRecorder.hooks } : state);
    turns++;
    state = turn.state;
    let companion: BattleTurnFrame["companion"] = null;
    if (!turn.playerTurnSkipped && getBattleOutcome(state) === null && state.activeCompanion) {
      const id = state.activeCompanion.id;
      const texts: CombatTextEvent[] = [];
      const recorder = frames && createBattleEventRecorder(context);
      state = processCompanionTurnStart(recorder ? { ...state, ...recorder.hooks } : state, texts);
      if (recorder) {
        companion = {
          id,
          texts,
          state: battleSnapshot(state),
          actions: recorder.events.companionActions,
          drawnCardUids: recorder.events.drawnCardUids,
        };
      }
    }
    if (frames && turnRecorder) {
      frames.push({ before: battleSnapshot(before), turn: snapshotTurn(turn), companion, ...turnRecorder.events });
    }
    if (!turn.playerTurnSkipped || state.wishOptions) break;
  }
  return { state: battleSnapshot(state), turns };
}
