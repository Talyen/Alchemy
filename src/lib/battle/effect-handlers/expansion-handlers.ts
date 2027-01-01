import { applyPotionMultiplier } from "../amount-helpers";
import { emitDamageText, emitNoticeText, emitMultiplyText, mergeCombatText } from "../combat-text-events";
import { drawKeywordCard } from "../draw";
import { applyEnemyPurge } from "../enemy-purge";
import { addEnemyStatus } from "../status-state";
import { offerDiscardChoice } from "../wish";
import { applyCardHealingBonus, scheduleCardEffects } from "../card-utility-resolution";
import type { EffectHandlers } from "./handler-types";
import { UTILITY_HANDLERS } from "./utility-handlers";

export const EXPANSION_HANDLERS = {
  "spend-card-resource": (state) => state,
  "purge-enemy": (state, _card, effect, _multiplier, texts, context) =>
    applyEnemyPurge(state, effect.amount, texts, context?.feedback),
  "halve-next-enemy-attack": (state, _card, _effect, _multiplier, texts, context) => {
    emitNoticeText(texts, "enemy", "stun", "", {
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return { ...state, reactions: { ...state.reactions, weakenNextAttack: true } };
  },
  "weaken-next-hit": (state, _card, effect, multiplier, texts, context) => {
    const amount = applyPotionMultiplier(effect.amount, multiplier);
    state.observer?.descriptionMagnitude?.("amount", amount);
    emitNoticeText(texts, "enemy", "stun", "", {
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return {
      ...state,
      flags: { ...state.flags, gutPunchReduction: Math.max(state.flags.gutPunchReduction, amount) },
    };
  },
  "remove-enemy-block": (state, _card, effect, _multiplier, texts, context) => {
    const amount = Math.min(effect.amount, state.enemyMitigation.block);
    if (amount <= 0) return state;
    emitDamageText(texts, "enemy", "block", amount, {
      impact: false,
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return { ...state, enemyMitigation: { ...state.enemyMitigation, block: state.enemyMitigation.block - amount } };
  },
  "preserve-enemy-poison": (state, _card, _effect, _multiplier, texts, context) => {
    emitNoticeText(texts, "enemy", "poison", "", {
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return { ...state, flags: { ...state.flags, preserveEnemyPoison: true } };
  },
  "keep-block": (state, _card, _effect, _multiplier, texts, context) => {
    emitNoticeText(texts, "player", "block", "", {
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return { ...state, flags: { ...state.flags, keepBlock: true } };
  },
  "prevent-stun-or-freeze": (state, _card, _effect, _multiplier, texts, context) => {
    mergeCombatText(texts, {
      kind: "notice",
      target: "player",
      stat: "stun",
      text: "Smelling Salts Ready",
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return { ...state, flags: { ...state.flags, preventStunOrFreeze: true } };
  },
  "transfer-burn": (state, card, _effect, multiplier, texts, context) => {
    const amount = state.playerStatuses.burn;
    if (amount <= 0) return state;
    const cleaned = UTILITY_HANDLERS["remove-player-status"](
      state,
      card,
      { kind: "remove-player-status", status: "burn" },
      multiplier,
      texts,
      context,
    );
    if (cleaned.enemyHealth <= 0) return cleaned;
    const transferred = addEnemyStatus(cleaned, "burn", amount);
    const added = transferred.enemyStatuses.burn - cleaned.enemyStatuses.burn;
    if (added > 0) {
      emitMultiplyText(texts, "enemy", "burn", added, {
        ...(context?.feedback ? { feedback: context.feedback } : {}),
      });
    }
    return transferred;
  },
  "heal-from-cleansed-bleed": (state, card, effect, multiplier, texts, context) => {
    const amount = state.playerStatuses.bleed;
    if (amount <= 0) return state;
    const cleaned = UTILITY_HANDLERS["remove-player-status"](
      state,
      card,
      { kind: "remove-player-status", status: "bleed" },
      multiplier,
      texts,
      context,
    );
    return UTILITY_HANDLERS.heal(
      cleaned,
      card,
      { kind: "heal", amount: amount * effect.amount },
      multiplier,
      texts,
      context,
    );
  },
  "heal-after-damage": (state, _card, effect, _multiplier, texts, context) => {
    emitNoticeText(texts, "player", "health", "", {
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    const amount = applyCardHealingBonus(effect.amount, context);
    state.observer?.descriptionMagnitude?.("amount", amount);
    return { ...state, flags: { ...state.flags, balmHealing: Math.max(state.flags.balmHealing, amount) } };
  },
  "reserve-mana": (state, _card, effect, _multiplier, texts, context) => {
    emitNoticeText(texts, "player", "mana", "", {
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return { ...state, flags: { ...state.flags, reserveMana: Math.max(state.flags.reserveMana, effect.amount) } };
  },
  "trap-enemy-attack": (state, card, effect, _multiplier, texts, context) => {
    emitNoticeText(texts, "enemy", "poison", "", {
      signal: "prepared",
      ...(context?.feedback ? { feedback: context.feedback } : {}),
    });
    return scheduleCardEffects(state, card, {
      trigger: "enemy-attack",
      remainingTurns: 1,
      effects: [{ kind: "damage", damageType: "poison", amount: effect.amount }],
    });
  },
  "draw-keyword-card": (state, _card, effect, _multiplier, combatTexts, context) =>
    drawKeywordCard(state, effect.keyword, { combatTexts, feedback: context?.feedback }),
  "choose-discard-card": (state, _card, effect, _multiplier, texts, context) => {
    const next = offerDiscardChoice(state, effect.keyword);
    if (next !== state) {
      emitNoticeText(texts, "player", "draw", "", {
        signal: "prepared",
        ...(context?.feedback ? { feedback: context.feedback } : {}),
      });
    }
    return next;
  },
} satisfies Partial<EffectHandlers>;
