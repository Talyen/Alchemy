import type { BattleCard, BattleCardEffect } from "../types";
import { createEffectDescription, isGoldTheftCard } from "../effect-description";
import { mapEffectChildren, visitBattleCardEffects } from "../effect-tree";
import { carryCardDescriptionMarks, renderCardDescription, withCardDescription } from "../card-description-model";
import { getCardDescription } from "../effect-metadata";
import { BattleCardEffectSchema } from "../effects/registry";
import { REND_FIXED_BLEED_VERSION, SHIELD_BASH_SPEND_VERSION } from "./card-definition-versions";
import { ELUSIVE_DODGE_PROBABILITY } from "@/lib/game-constants";

interface NormalizationResult {
  card: BattleCard;
  outcome: "unchanged" | "normalized" | "ambiguous";
  reason?: string;
}
type Damage = Extract<BattleCardEffect, { kind: "damage" }>;

function clause(effect: BattleCardEffect): string | undefined {
  const parts = createEffectDescription([effect])[0]?.parts;
  return parts?.length === 1 && typeof parts[0] === "string" ? parts[0] : undefined;
}

function occurrences(parts: readonly string[], text: string): number {
  let count = 0;
  for (const part of parts) {
    let position = part.indexOf(text);
    while (position !== -1) {
      count++;
      position = part.indexOf(text, position + text.length);
    }
  }
  return count;
}

function savedProse(card: BattleCard) {
  return card.description?.flatMap((line) => line.parts.filter((part) => typeof part === "string"));
}

function replaceSavedClause(card: BattleCard, oldClause: string, newClause: string): NormalizationResult {
  const replace = (text: string) => text.replaceAll(oldClause, newClause);
  const description = card.description?.map((line) => ({
    ...line,
    parts: line.parts.map((part) => (typeof part === "string" ? replace(part) : part)),
  }));
  const updated = description
    ? withCardDescription(card, description)
    : { ...card, descriptionLines: card.descriptionLines.map(replace) };
  return { card: updated, outcome: "normalized" };
}

/** Transmutation appends its Dodge outside any existing branches or scheduled effects. */
function hasLegacyElusiveDodge(card: BattleCard): boolean {
  const effect = card.effects.at(-1);
  return card.transmuted === "dodge" && effect?.kind === "dodge-next-attack" && effect.probability === undefined;
}

function normalizeElusive(card: BattleCard): NormalizationResult {
  if (!hasLegacyElusiveDodge(card)) return { card, outcome: "unchanged" };
  const oldClause = "Dodge the next attack";
  const effect = { kind: "dodge-next-attack" as const, probability: ELUSIVE_DODGE_PROBABILITY };
  const newClause = clause(effect)!;
  const prose = savedProse(card);
  if (occurrences(card.descriptionLines, oldClause) !== 1 || (prose && occurrences(prose, oldClause) !== 1))
    return { card, outcome: "ambiguous", reason: "Saved Elusive wording does not identify its appended Dodge" };
  return replaceSavedClause({ ...card, effects: [...card.effects.slice(0, -1), effect] }, oldClause, newClause);
}

/** Older Transmutation previews generated ordinary Gold wording. Keep all other saved clauses and marks. */
function normalizeTransmutedTheft(card: BattleCard): NormalizationResult {
  if (!card.transmuted || !card.descriptionLines.some((line) => line.includes("Gain ") && line.includes(" Gold")))
    return { card, outcome: "unchanged" };
  const generic = createEffectDescription(card.effects);
  const corrected = createEffectDescription(card.effects, card.id);
  const oldLines = renderCardDescription(card.effects, generic).descriptionLines;
  const newLines = renderCardDescription(card.effects, corrected).descriptionLines;
  const index = oldLines.findIndex((line, i) => line !== newLines[i] && card.descriptionLines.includes(line));
  if (index === -1) return { card, outcome: "unchanged" };
  const savedIndex = card.descriptionLines.indexOf(oldLines[index]!);
  const descriptionLines = card.descriptionLines.with(savedIndex, newLines[index]!);
  const description = card.description?.with(
    savedIndex,
    carryCardDescriptionMarks(card.description, corrected)[index]!,
  );
  return { card: { ...card, descriptionLines, ...(description && { description }) }, outcome: "normalized" };
}

/** Normalize identifiable retired rules without replacing saved modifications from the catalog. */
export function normalizeSavedCardDefinition(card: BattleCard): NormalizationResult {
  const elusive = normalizeElusive(card);
  const revised = isGoldTheftCard(card.id)
    ? normalizeTransmutedTheft(elusive.card)
    : card.id === "rend"
      ? normalizeRend(elusive.card)
      : normalizeShieldBash(elusive.card);
  if (revised.outcome === "ambiguous") return revised;
  if (elusive.outcome === "ambiguous") return { ...elusive, card: revised.card };
  return { card: revised.card, outcome: elusive.outcome === "normalized" ? "normalized" : revised.outcome };
}

function normalizeRend(card: BattleCard): NormalizationResult {
  const [damage, ...remaining] = card.effects;
  if (
    (card.definitionVersion ?? 0) >= REND_FIXED_BLEED_VERSION ||
    damage?.kind !== "damage" ||
    !damage.doubleIfEnemyBleeding
  )
    return { card, outcome: "unchanged" };

  const { doubleIfEnemyBleeding: _retired, ...base } = damage;
  const updatedDamage: Damage = { ...base, bonusIfTargetBleeding: 3 };
  const retiredLine = "Doubled if the enemy was already Bleeding";
  const description = getCardDescription(card);
  const lineIndex = description.findIndex(({ parts }) => parts.length === 1 && parts[0] === retiredLine);
  if (
    !BattleCardEffectSchema.safeParse(updatedDamage).success ||
    lineIndex === -1 ||
    card.descriptionLines[lineIndex] !== retiredLine ||
    occurrences(card.descriptionLines, retiredLine) !== 1 ||
    (!card.description &&
      renderCardDescription(card.effects, description).descriptionLines.join("\n") !== card.descriptionLines.join("\n"))
  )
    return { card, outcome: "ambiguous", reason: "Saved Rend does not identify one matching Bleed bonus" };

  const updatedDescription = createEffectDescription([updatedDamage]);
  const bonusLine = updatedDescription.find(({ parts }) =>
    parts.some((part) => typeof part !== "string" && part.references[0]?.field === "bonusIfTargetBleeding"),
  )!;
  return {
    card: withCardDescription(
      { ...card, definitionVersion: REND_FIXED_BLEED_VERSION, effects: [updatedDamage, ...remaining] },
      description.map((line, index) => (index === lineIndex ? bonusLine : line)),
    ),
    outcome: "normalized",
  };
}

function normalizeShieldBash(card: BattleCard): NormalizationResult {
  if (card.id !== "shield-bash" || (card.definitionVersion ?? 0) >= SHIELD_BASH_SPEND_VERSION)
    return { card, outcome: "unchanged" };
  const selectors: Damage[] = [];
  visitBattleCardEffects(card.effects, (effect) => {
    if (effect.kind === "damage" && effect.equalToBlock) selectors.push(effect);
  });
  const effect = selectors[0];
  if (selectors.length !== 1 || !effect || effect.equalToBlockPercent !== 50 || effect.damageTypePool)
    return { card, outcome: "ambiguous", reason: "Expected one half-Block selector with a single damage type" };

  const oldClause = clause({ ...effect, spendBlock: false });
  const newClause = clause({ ...effect, spendBlock: true });
  if (!oldClause || !newClause)
    return { card, outcome: "ambiguous", reason: "Scaling clause has an unsupported description shape" };
  const prose = savedProse(card);
  const oldCount = occurrences(card.descriptionLines, oldClause);
  const newCount = occurrences(card.descriptionLines, newClause);
  if (oldCount + newCount !== 1 || (prose && occurrences(prose, oldClause) + occurrences(prose, newClause) !== 1))
    return { card, outcome: "ambiguous", reason: "Saved wording does not identify exactly one matching Block clause" };
  if (newCount && !effect.spendBlock)
    return { card, outcome: "ambiguous", reason: "Saved spending wording disagrees with its non-spending effect" };

  const update = (candidate: BattleCardEffect): BattleCardEffect =>
    candidate === effect ? { ...effect, spendBlock: true } : mapEffectChildren(candidate, update);
  return replaceSavedClause(
    { ...card, definitionVersion: SHIELD_BASH_SPEND_VERSION, effects: card.effects.map(update) },
    oldClause,
    newClause,
  );
}
