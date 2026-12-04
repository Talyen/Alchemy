import { chance, damage, playerStatus } from "./cards/card-effects";
import { getCatalogArt, risenSkeletonCompanion } from "./assets";
import { titleFromSlug } from "./catalog-title";
import type { BattleCardEffect, CompanionDefinition, CompanionId } from "./types";
import { mapEffectChildren } from "./effect-tree";

function companion(
  id: CompanionId,
  effect: BattleCardEffect,
  name = titleFromSlug(id),
  art = getCatalogArt(`${id}-companion`),
): CompanionDefinition {
  return { id, title: `${name} Companion`, art, turnStartEffects: [effect] };
}

export const companionLibrary: Record<CompanionId, CompanionDefinition> = {
  wolf: companion("wolf", damage("bleed", 1, { damageTypePool: ["bleed", "physical"] })),
  "lizard-scout": companion("lizard-scout", damage("poison", 1)),
  "frost-whelp": companion("frost-whelp", damage("freeze", 1)),
  bear: companion("bear", damage("stun", 1)),
  panther: companion("panther", damage("bleed", 1)),
  phoenix: companion("phoenix", damage("burn", 1)),
  skeleton: companion("skeleton", damage("physical", 1), "Risen Skeleton", risenSkeletonCompanion),
  pixie: companion("pixie", { kind: "heal", amount: 1 }),
  "mana-moth": companion("mana-moth", { kind: "restore-mana", amount: 1, allowOverflow: true }),
  "will-o-wisp": companion("will-o-wisp", { kind: "remove-harmful-status", amount: 1 }, "Will-o'-Wisp"),
  "golden-retriever": companion("golden-retriever", { kind: "gain-gold", amount: 1 }),
  "shield-scarab": companion("shield-scarab", playerStatus("block", 2)),
  "library-owl": companion("library-owl", { kind: "draw-cards", amount: 1 }),
  hedgehog: companion("hedgehog", playerStatus("thorns", 1)),
  fox: companion("fox", damage("stun", 1, { damageTypePool: ["stun", "bleed"] })),
};

export const defaultCompanionBondLevels: Record<CompanionId, number> = Object.fromEntries(
  Object.keys(companionLibrary).map((id) => [id, 0]),
) as Record<CompanionId, number>;

export interface CompanionDamageModifiers {
  damageBonus: number;
  damageMultiplier: number;
}

export function getModifiedCompanionEffects(
  companion: CompanionDefinition,
  bondLevel: number,
  modifiers: CompanionDamageModifiers,
): BattleCardEffect[] {
  const bonusTrigger = companion.id === "mana-moth" || companion.id === "library-owl";
  const bonusHeal = companion.id === "will-o-wisp";
  const amountBond = bonusTrigger || bonusHeal ? 0 : bondLevel;

  // Apply Bond before damage bonuses, retaining the original arithmetic order.
  // One walk avoids constructing an intermediate bonded effect tree.
  function scale(effect: BattleCardEffect): BattleCardEffect {
    if (effect.kind === "damage") {
      const bonus = modifiers.damageBonus;
      return { ...effect, amount: Math.round((effect.amount + amountBond + bonus) * modifiers.damageMultiplier) };
    }
    if (
      amountBond !== 0 &&
      (effect.kind === "heal" ||
        effect.kind === "gain-gold" ||
        (effect.kind === "player-status" && companion.id !== "wolf"))
    ) {
      return { ...effect, amount: effect.amount + amountBond };
    }
    return mapEffectChildren(effect, scale);
  }
  const effects = companion.turnStartEffects.map(scale);
  if (bondLevel !== 0) {
    if (bonusTrigger) {
      effects.push(chance(bondLevel / 4, companion.turnStartEffects.map(scale)));
    } else if (bonusHeal) {
      effects.push({ kind: "heal", amount: bondLevel });
    }
  }
  // Utility leaves and nested type pools can still belong to the catalog.
  // Callers own the modified tree, including when Bond leaves it unchanged.
  return structuredClone(effects);
}
