import { capitalizeWord } from "@/lib/utils";
import { getModifiedCompanionEffects, type CompanionDamageModifiers } from "../companions";
import type { CompanionDefinition, BattleCardEffect } from "../types";

function companionAction(effect: BattleCardEffect): string | null {
  switch (effect.kind) {
    case "damage":
    case "random-damage": {
      const amount =
        effect.kind === "damage" || effect.minAmount === effect.maxAmount
          ? effect.kind === "damage"
            ? effect.amount
            : effect.minAmount
          : `${effect.minAmount}–${effect.maxAmount}`;
      const types = effect.damageTypePool?.length
        ? effect.damageTypePool.map(capitalizeWord)
        : effect.kind === "damage"
          ? [capitalizeWord(effect.damageType)]
          : [];
      const last = types.pop();
      const damageLabel = types.length > 0 ? `${types.join(", ")} or ${last}` : last;
      if (!damageLabel) return null;
      return `Deals ${amount} ${damageLabel} damage`;
    }
    case "heal":
      return `Restores ${effect.amount} Health`;
    case "restore-mana":
      return `Gain ${effect.amount} Mana`;
    case "remove-harmful-status": {
      if (effect.removeAll) return "Cleanses all harmful status effects";
      const amount = effect.amount ?? 0;
      return `Cleanses ${amount} harmful status effect${amount === 1 ? "" : "s"}`;
    }
    case "gain-gold":
      return `Gain ${effect.amount} Gold`;
    case "player-status":
      return effect.status === "block" || effect.status === "thorns"
        ? `Gains ${effect.amount} ${capitalizeWord(effect.status)}`
        : null;
    case "draw-cards": {
      return effect.amount === 1 ? "Draw a Card" : `Draw ${effect.amount} Cards`;
    }
    case "chance": {
      const success = effect.successEffects[0] ? companionAction(effect.successEffects[0]) : null;
      const failure = effect.failureEffects[0] ? companionAction(effect.failureEffects[0]) : null;
      return success && failure ? `${success} or ${failure}` : null;
    }
    case "wish":
    case "lose-mana":
    case "lose-max-mana":
    case "gain-max-mana":
    case "summon-companion":
    case "remove-player-status":
    case "self-damage":
    case "companion-action":
    case "random-draw":
    case "lose-health":
    case "remove-enemy-armor":
    case "multiply-enemy-status":
    case "cleanse-player-status-to-damage":
    case "repeat-over-turns":
    case "next-hit-crit":
    case "next-hit-leech":
    case "play-next-card-twice":
    case "next-hit-poison":
    case "next-archery-free":
    case "choose-discard-card":
    case "draw-keyword-card":
    case "heal-after-damage":
    case "heal-from-cleansed-bleed":
    case "keep-block":
    case "preserve-enemy-poison":
    case "purge-enemy":
    case "halve-next-enemy-attack":
    case "weaken-next-hit":
    case "remove-enemy-block":
    case "reserve-mana":
    case "spend-card-resource":
    case "transfer-burn":
    case "trap-enemy-attack":
    case "dodge-next-attack":
    case "prevent-stun-or-freeze":
      return null;
  }
}

export function getCompanionDescriptionLines(
  companion: CompanionDefinition,
  bondLevel = 0,
  damageBonus: number | CompanionDamageModifiers = 0,
): string[] {
  const modifiers = typeof damageBonus === "number" ? { damageBonus, damageMultiplier: 1 } : damageBonus;
  const effects = getModifiedCompanionEffects(companion, bondLevel, modifiers);
  const first = effects[0];
  if (first?.kind === "player-status" && first.status === "thorns" && first.ifAbsent)
    return [`Each turn, gain ${first.amount} Thorns if you have none`];
  const firstAction = first ? companionAction(first) : null;
  const bonus = effects[1];
  const overflow = effects.some((effect) => effect.kind === "restore-mana" && effect.allowOverflow)
    ? ", allowing overflow"
    : "";
  if (bonus?.kind === "chance" && bonus.failureEffects.length === 0 && firstAction) {
    const action = companion.id === "mana-moth" ? "grant" : "draw";
    return [
      `${firstAction} each turn, with a ${Math.round(bonus.probability * 100)}% chance to ${action} 1 more${overflow}`,
    ];
  }
  const actions: string[] = [];
  for (let index = 0; index < effects.length; index++) {
    const action = index === 0 ? firstAction : companionAction(effects[index]!);
    if (action != null) actions.push(action);
  }
  if (actions.length === 0) return ["Acts at the start of each turn"];
  return [
    `${actions.map((action, index) => (index === 0 ? action : action.charAt(0).toLowerCase() + action.slice(1))).join(" and ")} each turn${overflow}`,
  ];
}
