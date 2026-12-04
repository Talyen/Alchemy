import { GEAR_HERO_AFFINITY_AFFIX_WEIGHT } from "@/lib/game-constants";
import type { KeywordId } from "@/lib/game-data";
import { pickWeighted, takeRandomItem } from "@/lib/rng";
import { affixMatchesAffinity, rollAffixValue } from "./affixes";
import { gearAffixList, type GearAffixDefinition } from "./affix-catalog";
import type { GearDefinition } from "./definitions";
import type { GearAffixRoll } from "./types";

function createEligibleAffixPool(definition: GearDefinition, excludedIds?: ReadonlySet<string>): GearAffixDefinition[] {
  return gearAffixList.filter(
    (affix) =>
      !affix.uniqueOnly &&
      !excludedIds?.has(affix.id) &&
      (definition.affixAspect === "both" || affix.aspect === definition.affixAspect) &&
      affixMatchesAffinity(affix, definition.affinityKeywords),
  );
}

export function buildEligibleAffixPool(
  definition: GearDefinition,
  excludedIds?: ReadonlySet<string>,
): readonly GearAffixDefinition[] {
  return createEligibleAffixPool(definition, excludedIds);
}

export function rollAffixes(
  definition: GearDefinition,
  count: number,
  rng: () => number,
  heroKeywords: readonly KeywordId[] = [],
): GearAffixRoll[] {
  if (count === 0) return [];
  const remaining = createEligibleAffixPool(definition);
  const effectiveCount = Math.min(count, remaining.length);
  const selected: GearAffixRoll[] = [];
  const rarity = definition.rarity;

  for (let pick = 0; pick < effectiveCount; pick += 1) {
    const chosen = heroKeywords.length
      ? pickWeighted(
          remaining,
          (affix) => (affixMatchesAffinity(affix, heroKeywords) ? GEAR_HERO_AFFINITY_AFFIX_WEIGHT : 1),
          rng,
        )
      : takeRandomItem(remaining, rng);
    if (!chosen) break;
    if (heroKeywords.length) remaining.splice(remaining.indexOf(chosen), 1);
    selected.push({ id: chosen.id, value: rollAffixValue(chosen, rarity, rng) });
  }

  return selected;
}
