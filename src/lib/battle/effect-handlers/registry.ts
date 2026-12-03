import { scheduleCardEffects } from "../card-utility-resolution";
import { resolveReactionAction, resolveSecondaryAction } from "../action-context";
import { resolveBattleSequence } from "../battle-sequence";
import { applyPotionMultiplier, cardPotionMultiplier } from "../amount-helpers";
import { mergeCombatText, emitNoticeText } from "../combat-text-events";
import { resolvePendingBattleReactions } from "../enemy-attack-damage";
import { resolveCompanionTurnStart } from "../companion-effects";
import { hasEncounterBenefit } from "../encounter-trait-state";
import { getBattleOutcome, isPlayerDefeated } from "../battle-outcome";
import type { BattleCard, BattleCardEffect, BattleCardEffectKind } from "@/lib/game-data";
import { isRecursiveBattleCardEffectKind } from "@/lib/game-data";
import type { BattleState, CombatTextEvent, PendingTurnStartPulse } from "../types";
import { getBattleRng, rollChance } from "@/lib/rng";
import { logError } from "../../error-logger";
import {
  isCardEffectOrigin,
  type CardEffectResolutionContext,
  type EffectHandler,
  type EffectHandlers,
} from "./handler-types";
import { DAMAGE_HANDLERS } from "./damage-handlers";
import { STATUS_HANDLERS } from "./status-handlers";
import { UTILITY_HANDLERS } from "./utility-handlers";
import { EXPANSION_HANDLERS } from "./expansion-handlers";
import { drawCardsWithEmergencyWish, SIMPLE_HANDLERS } from "./simple-handlers";

type RegisteredEffectKind = keyof EffectHandlers;

// Companion actions close over applyCardEffects here so companion-effects
// never imports back into the registry.
export const EFFECT_APPLY_BY_KIND: EffectHandlers = {
  ...DAMAGE_HANDLERS,
  ...STATUS_HANDLERS,
  ...UTILITY_HANDLERS,
  ...SIMPLE_HANDLERS,
  ...EXPANSION_HANDLERS,
  "companion-action": (state, _card, effect, potionMult, combatTexts, context) => {
    let nextState = state;
    const actions = applyPotionMultiplier(effect.amount, potionMult);
    state.observer?.descriptionMagnitude?.("amount", actions);
    for (let action = 0; action < actions; action += 1) {
      nextState = resolveCompanionTurnStart(nextState, combatTexts, (current, card, texts, companionContext) =>
        applyCardEffects(current, card, texts, {
          ...companionContext,
          manaAtStart: current.mana,
          feedback: context?.feedback,
        }),
      );
    }
    return nextState;
  },
};

const registeredKinds = [
  ...[DAMAGE_HANDLERS, STATUS_HANDLERS, UTILITY_HANDLERS, SIMPLE_HANDLERS, EXPANSION_HANDLERS].flatMap((group) =>
    Object.keys(group),
  ),
  "companion-action",
];
if (new Set(registeredKinds).size !== registeredKinds.length) {
  throw new Error("Duplicate card effect handler kind");
}

function hasEffectApplyHandler(kind: BattleCardEffectKind): kind is RegisteredEffectKind {
  return !isRecursiveBattleCardEffectKind(kind) && Object.hasOwn(EFFECT_APPLY_BY_KIND, kind);
}

export function applyEffectByKind(
  state: BattleState,
  card: BattleCard,
  effect: BattleCardEffect,
  potionMult: number,
  combatTexts: CombatTextEvent[],
  context?: CardEffectResolutionContext,
): BattleState {
  const kind = effect.kind;
  if (!hasEffectApplyHandler(kind)) {
    console.warn(`[Battle] Missing handler for effect kind: ${kind}`);
    logError(`Missing handler for effect kind: ${kind}`, "battle", { kind });
    return state;
  }
  // TypeScript loses the key/effect correlation when indexing a union of
  // functions. Dispatch derives the key from this same effect; keep the sole
  // widening at that boundary, while tables and direct callers stay typed.
  const apply = EFFECT_APPLY_BY_KIND[kind] as EffectHandler;
  let nextState = apply(state, card, effect, potionMult, combatTexts, context);
  if (kind === "summon-companion" && hasEncounterBenefit(state, "eager-pack")) {
    // Eager Pack is two immediate Companion actions on summon by design
    // ("Your Companions act twice when summoned"), not one.
    nextState = resolveCompanionTurnStart(nextState, combatTexts, applyCardEffects);
    nextState = resolveCompanionTurnStart(nextState, combatTexts, applyCardEffects);
  }
  if (
    effect.kind === "gain-max-mana" &&
    effect.amount > 0 &&
    state.trinketEffects.drawOnCardCrystalGain &&
    isCardEffectOrigin(context)
  ) {
    nextState = resolvePendingBattleReactions(nextState, combatTexts);
    if (!isPlayerDefeated(nextState)) nextState = drawCardsWithEmergencyWish(nextState, 1, combatTexts);
  }
  return resolvePendingBattleReactions(nextState, combatTexts);
}

function applySingleEffect(
  state: BattleState,
  card: BattleCard,
  effect: BattleCardEffect,
  potionMult: number,
  combatTexts: CombatTextEvent[],
  context: CardEffectResolutionContext,
): BattleState {
  if (state.observer)
    return state.observer.effect(card, effect, () => {
      // Inspection needs each authored result before the display rail merges
      // it with another effect. Live resolution keeps its existing output path.
      const texts: CombatTextEvent[] = [];
      const result = resolveSingleEffect(state, card, effect, potionMult, texts, context);
      state.observer?.directFeedback?.(
        texts.flatMap((event) =>
          event.feedback === "primary" && event.kind !== "notice"
            ? [{ target: event.target, kind: event.kind, stat: event.stat, amount: event.amount }]
            : [],
        ),
      );
      for (const event of texts) mergeCombatText(combatTexts, event);
      return result;
    });
  return resolveSingleEffect(state, card, effect, potionMult, combatTexts, context);
}

function resolveSingleEffect(
  state: BattleState,
  card: BattleCard,
  effect: BattleCardEffect,
  potionMult: number,
  combatTexts: CombatTextEvent[],
  context: CardEffectResolutionContext,
): BattleState {
  if (isPlayerDefeated(state)) return state;
  if (effect.kind === "chance") {
    const rng = getBattleRng(state);
    const success = rollChance(effect.probability, rng);
    state.observer?.branch(effect, success);
    context.onChanceResolved?.(effect, success);
    const branch = success ? effect.successEffects : effect.failureEffects;

    return resolveBattleSequence(
      state,
      branch,
      combatTexts,
      (s, nested) => applySingleEffect(s, card, nested, potionMult, combatTexts, context),
      { kind: "each-step", settle: resolvePendingBattleReactions },
    );
  }

  if (effect.kind === "repeat-over-turns") {
    emitNoticeText(combatTexts, "player", "scheduled", "", {
      ...(context.feedback ? { feedback: context.feedback } : {}),
    });
    return scheduleCardEffects(state, card, { remainingTurns: effect.remainingTurns, effects: effect.effects });
  }

  return applyEffectByKind(state, card, effect, potionMult, combatTexts, context);
}

function ineffectiveEffectFeedback(effect: BattleCardEffect): CombatTextEvent | null {
  const feedback = { target: "player", kind: "status", stat: "effect", amount: 0, impact: false } as const;
  switch (effect.kind) {
    case "remove-harmful-status":
    case "remove-player-status":
    case "cleanse-player-status-to-damage":
      return { target: "player", kind: "notice", stat: "cleanse", text: "Nothing to Cleanse" };
    case "damage":
      return { ...feedback, target: "enemy", kind: "damage", stat: effect.damageType };
    case "multiply-enemy-status":
      return { ...feedback, target: "enemy", kind: "multiply", stat: effect.status };
    case "remove-enemy-armor":
      return { ...feedback, target: "enemy", stat: "armor" };
    case "player-status":
      return { ...feedback, stat: effect.status };
    case "heal":
    case "lose-health":
      return { ...feedback, stat: "health" };
    case "restore-mana":
    case "lose-mana":
    case "lose-max-mana":
    case "gain-max-mana":
      return { ...feedback, stat: "mana" };
    case "companion-action":
      return { ...feedback, stat: "companion" };
    case "wish":
    case "self-damage":
    case "random-damage":
    case "summon-companion":
    case "random-draw":
    case "gain-gold":
    case "draw-cards":
    case "next-hit-crit":
    case "next-hit-leech":
    case "play-next-card-twice":
    case "next-hit-poison":
    case "next-archery-free":
    case "dodge-next-attack":
    case "chance":
    case "choose-discard-card":
    case "draw-keyword-card":
    case "heal-after-damage":
    case "heal-from-cleansed-bleed":
    case "halve-next-enemy-attack":
    case "weaken-next-hit":
    case "keep-block":
    case "prevent-stun-or-freeze":
    case "preserve-enemy-poison":
    case "purge-enemy":
    case "remove-enemy-block":
    case "reserve-mana":
    case "spend-card-resource":
    case "transfer-burn":
    case "trap-enemy-attack":
    case "repeat-over-turns":
      return feedback;
  }
}

function resolveCardEffects(
  state: BattleState,
  card: BattleCard,
  combatTexts: CombatTextEvent[],
  context: CardEffectResolutionContext = {
    manaAtStart: state.mana,
  },
): BattleState {
  // Earlier turn-start actions share the output rail, but cannot acknowledge
  // this card or Companion's ineffective action on its behalf.
  context = {
    ...context,
    forgeTriggers: new Set<string>(),
    cardHealingBonus:
      state.trinketEffects.additionalCardHealing > 0 && isCardEffectOrigin(context)
        ? { remaining: state.trinketEffects.additionalCardHealing }
        : undefined,
    attackLeechBlock:
      state.gearEffects.attackLeechOverflowBlockCap > 0 && context.origin !== "companion"
        ? { remaining: state.gearEffects.attackLeechOverflowBlockCap }
        : undefined,
    feedback:
      context.feedback ??
      (context.origin === "played-card" ? "primary" : context.origin || state.action ? "secondary" : undefined),
  };
  const effectTexts: CombatTextEvent[] = [];
  const potionMult = cardPotionMultiplier(state, card);
  const result = resolveBattleSequence(
    state,
    card.effects,
    effectTexts,
    (currentState, effect) => {
      if (!context.onEffectResolved)
        return applySingleEffect(currentState, card, effect, potionMult, effectTexts, context);
      const texts: CombatTextEvent[] = [];
      const after = applySingleEffect(currentState, card, effect, potionMult, texts, context);
      context.onEffectResolved(effect, currentState, after, texts);
      for (const event of texts) mergeCombatText(effectTexts, event);
      return after;
    },
    { kind: "each-step", settle: resolvePendingBattleReactions },
  );
  const primary = card.effects[0];
  if (
    !effectTexts.some((event) => event.feedback === context.feedback) &&
    !isPlayerDefeated(state) &&
    primary &&
    (hasEffectApplyHandler(primary.kind) || isRecursiveBattleCardEffectKind(primary.kind))
  ) {
    const feedback = ineffectiveEffectFeedback(primary);
    if (feedback && (feedback.target === "player" || state.enemyHealth > 0))
      mergeCombatText(effectTexts, { ...feedback, ...(context.feedback ? { feedback: context.feedback } : {}) });
  }
  // Direct emitters mark authored outcomes before any proc can merge into them.
  // Damage/healing take precedence; otherwise the first successful authored result
  // acknowledges the action. Costs and triggered rewards never win by magnitude.
  let firstDirect: CombatTextEvent | undefined;
  let firstMeaningful: CombatTextEvent | undefined;
  let hasImpact = false;
  for (const event of effectTexts) {
    // A commanded Companion owns its own later impact. It must not demote the
    // card's Block or other authored result before that separate action plays.
    if (event.feedback !== "primary" || (event.companionActionId !== undefined && context.origin !== "companion"))
      continue;
    firstDirect ??= event;
    if (event.kind === "notice" || event.amount !== 0) {
      firstMeaningful ??= event;
      if (event.kind === "damage" || event.kind === "heal") hasImpact = true;
    }
  }
  const first = firstMeaningful ?? firstDirect;
  for (const event of effectTexts) {
    if (!context.feedback || (event.companionActionId !== undefined && context.origin !== "companion")) {
      mergeCombatText(combatTexts, event);
      continue;
    }
    const main =
      event.feedback === "primary" && (hasImpact ? event.kind === "damage" || event.kind === "heal" : event === first);
    mergeCombatText(combatTexts, { ...event, feedback: main ? "primary" : "secondary" });
  }
  return result;
}

export function applyCardEffects(
  state: BattleState,
  card: BattleCard,
  combatTexts: CombatTextEvent[],
  context?: CardEffectResolutionContext,
): BattleState {
  return resolveReactionAction(state, (current) => ({ state: resolveCardEffects(current, card, combatTexts, context) }))
    .state;
}

export function resolveScheduledCardEffects(
  state: BattleState,
  pulses: readonly PendingTurnStartPulse[],
  combatTexts: CombatTextEvent[],
  fallback: Pick<BattleCard, "id" | "title">,
): BattleState {
  return resolveSecondaryAction(state, "delayed-card", (current) => {
    for (const pulse of pulses) {
      if (getBattleOutcome(current) !== null) break;
      const card: BattleCard = {
        ...fallback,
        art: "",
        descriptionLines: [],
        cost: 0,
        ...pulse.sourceCard,
        effects: pulse.effects,
      };
      current = applyCardEffects(current, card, combatTexts, { manaAtStart: current.mana, origin: "triggered-card" });
    }
    return current;
  });
}
