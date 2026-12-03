import { getCatalogArt } from "../assets";
import { capitalizeWord } from "@/lib/utils";
import { companionLibrary } from "../companions";
import { appendCardDescriptionTrailer, createEffectDescription } from "../effect-metadata";
import { withCardDescription, type CardDescription } from "../card-description-model";
import type { BattleCard, BattleCardEffect, DamageType, KeywordId } from "../types";
import { getCompanionDescriptionLines } from "./companion-turn-description";

interface CardBaseInput {
  id: BattleCard["id"];
  definitionVersion?: number;
  title?: string;
  art?: BattleCard["art"];
  cost?: number;
}

function deriveTitle(id: string, customTitle?: string): string {
  if (customTitle) return customTitle;
  const base = id.endsWith("-companion") ? id.slice(0, -10) : id;
  return base.split("-").map(capitalizeWord).join(" ");
}

type DamageCardInput = CardBaseInput & {
  damageType: DamageType;
  amount: number;
  lifesteal?: boolean;
  tags?: KeywordId[];
};
export function damageCard({ damageType, amount, lifesteal = false, ...base }: DamageCardInput): BattleCard {
  return effectsCard(
    base.id,
    [{ kind: "damage", damageType, amount, ...(lifesteal ? { lifesteal: true } : {}) }],
    base,
  );
}

type PlayerStatusCardInput = CardBaseInput & { status: "block" | "armor" | "thorns" | "forge"; amount: number };
export function playerStatusCard({ status, amount, ...base }: PlayerStatusCardInput): BattleCard {
  return effectsCard(base.id, [{ kind: "player-status", status, amount }], base);
}

type EffectsCardOptions<E extends BattleCardEffect[]> = Omit<CardBaseInput, "id"> & {
  describe?: (effects: E) => CardDescription;
  tags?: KeywordId[];
  consume?: boolean;
};
export function effectsCard<const E extends BattleCardEffect[]>(
  id: BattleCard["id"],
  effects: E,
  { definitionVersion, title, art, tags, consume = false, describe, cost = 1 }: EffectsCardOptions<E> = {},
): BattleCard {
  const description = [...(describe ? describe(effects) : createEffectDescription(effects, id))];
  appendCardDescriptionTrailer(description, tags, consume);
  return withCardDescription(
    {
      id,
      ...(definitionVersion !== undefined && { definitionVersion }),
      title: deriveTitle(id, title),
      descriptionLines: [],
      art: art ?? getCatalogArt(id),
      cost,
      ...(tags ? { tags } : {}),
      ...(consume ? { consume: true } : {}),
      effects,
    },
    description,
  );
}

type SummonCompanionCardInput = CardBaseInput & { companionId: import("../types").CompanionId };
export function summonCompanionCard({
  id,
  definitionVersion,
  title,
  art,
  companionId,
  cost = 1,
}: SummonCompanionCardInput): BattleCard {
  const companion = companionLibrary[companionId];
  const turnEffects = companion.turnStartEffects;
  if (turnEffects.length === 0)
    throw new Error(`Companion ${companionId} must have at least one turn-start effect for summon card ${id}`);
  const descriptionLines = getCompanionDescriptionLines(companion);
  descriptionLines.push("Companion");
  // Companion names (including "Risen Skeleton" and "Will-o'-Wisp") come from
  // the companion definition — never from capitalizing the card id.
  const companionTitle = companion.title.endsWith(" Companion")
    ? companion.title.slice(0, -" Companion".length)
    : undefined;
  return withCardDescription(
    {
      id,
      ...(definitionVersion !== undefined && { definitionVersion }),
      title: title ?? companionTitle ?? deriveTitle(id),
      descriptionLines,
      art: art ?? companion.art,
      cost,
      effects: [{ kind: "summon-companion", companionId }],
    },
    descriptionLines.map((line, index) => ({
      parts: [line],
      role: index === descriptionLines.length - 1 ? "keyword" : "effect",
    })),
  );
}
