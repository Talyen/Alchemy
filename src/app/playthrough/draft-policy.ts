import { nominalCardValue } from "@/lib/battle";
import { companionLibrary, visitBattleCardEffects, type BattleCard, type CharacterId } from "@/lib/game-data";
import { createStrategyScorer } from "./archetype-policy";
import type { CareerConfig } from "./types";
import { potionUtility } from "./brewing-policy";

function summonedCompanion(card: BattleCard) {
  let companion: (typeof companionLibrary)[keyof typeof companionLibrary] | undefined;
  visitBattleCardEffects(card.effects, (effect) => {
    if (effect.kind !== "summon-companion") return false;
    companion = companionLibrary[effect.companionId];
    return true;
  });
  return companion;
}

/** Starter picks need repeatable attacks and a usable hand, beyond keyword overlap. */
export function scoreStarterDraftCard(
  policy: CareerConfig["policy"],
  hero: CharacterId,
  card: BattleCard,
  deck: readonly BattleCard[],
  base = createStrategyScorer(policy, hero, deck).card(card),
): number {
  if (policy !== "archetype" || hero !== "wildcard") return base;

  const companion = summonedCompanion(card);
  if (!companion) {
    if (card.consume) return base;
    const { damage, defense } = nominalCardValue(card.effects);
    let attackBonus = damage > 0 ? 12 : 0;
    let defenseBonus = defense > 0 ? 6 : 0;
    for (const entry of deck) {
      if (attackBonus === 0 && defenseBonus === 0) break;
      if (entry.consume) continue;
      const value = nominalCardValue(entry.effects);
      if (attackBonus > 0 && value.damage > 0) attackBonus -= 6;
      if (value.defense > 0) defenseBonus = 0;
    }
    return base + attackBonus + defenseBonus;
  }

  const summons = deck.reduce((count, entry) => count + Number(Boolean(summonedCompanion(entry))), 0);
  const action = { ...card, effects: companion.turnStartEffects };
  const combatPayoff = visitBattleCardEffects(
    action.effects,
    (effect) =>
      (effect.kind === "damage" ||
        effect.kind === "heal" ||
        effect.kind === "draw-cards" ||
        effect.kind === "restore-mana" ||
        effect.kind === "player-status") &&
      effect.amount > 0,
  );
  // Only one Companion is active. Replacements cannot multiply its recurring action.
  return base + potionUtility(action) * 3 + (summons === 0 && combatPayoff ? 8 : 0) - summons * 12;
}
