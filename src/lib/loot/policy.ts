import { LOOT_ACCOUNT_MULTIPLIERS, LOOT_DEPTH_CURVES, LOOT_SOURCE_WEIGHTS } from "@/lib/game-constants";
import type { DifficultyId } from "@/lib/game-data";
import { clamp, lerp } from "@/lib/math";
import { pickWeighted, prepareWeightedPicker } from "@/lib/rng";

export type LootSource = keyof typeof LOOT_SOURCE_WEIGHTS;
type LootKind = keyof (typeof LOOT_SOURCE_WEIGHTS)[LootSource];
/**
 * Fallback preference when scaling and pool filtering empty every weight.
 * Basic first so premium-only sources (e.g. an early boss) still offer Basic
 * Gear; cards are the terminal combat fallback when no Gear is available.
 */
const LOOT_FALLBACK_ORDER: readonly LootKind[] = ["basic", "card", "astral", "unique", "boon", "trinket"];
export type PremiumLootKind = keyof typeof LOOT_DEPTH_CURVES;
const PREMIUM_LOOT_KINDS = Object.keys(LOOT_DEPTH_CURVES) as PremiumLootKind[];
export type LootWeights = Record<LootKind, number>;
export type LootAvailability = Partial<Record<LootKind, boolean>>;
export type LootGroup = "card" | "gear" | "boon" | "trinket";
export type LootGearRarity = "basic" | "astral" | "unique";

export interface LootProgress {
  depth: number;
  highestCompletedDifficulty: DifficultyId | null;
}

export function lootDepthMultiplier(kind: PremiumLootKind, depth: number): number {
  const curve = LOOT_DEPTH_CURVES[kind];
  const first = curve[0];
  if (!first || depth < first.depth) return 0;
  for (let index = 1; index < curve.length; index += 1) {
    const before = curve[index - 1];
    const after = curve[index];
    if (before && after && depth <= after.depth)
      return lerp(before.weight, after.weight, (depth - before.depth) / (after.depth - before.depth));
  }
  const last = curve[curve.length - 1];
  return last ? last.weight : 0;
}

export function isLootEligible(kind: PremiumLootKind, depth: number): boolean {
  return lootDepthMultiplier(kind, depth) > 0;
}

export function lootAccountMultiplier(difficulty: DifficultyId | null): number {
  return LOOT_ACCOUNT_MULTIPLIERS[difficulty ?? "none"];
}

function normalizeLootWeights(weights: LootWeights, available: LootAvailability = {}): LootWeights {
  // Callers supply a fresh, private record. Preserve its key order so sums
  // and seeded bucket boundaries retain their existing floating-point values.
  const kinds = Object.keys(weights) as LootKind[];
  let total = 0;
  for (const kind of kinds) {
    if (available[kind] === false) weights[kind] = 0;
    total += weights[kind];
  }
  if (total === 0) {
    const fallback = LOOT_FALLBACK_ORDER.find((kind) => available[kind] !== false);
    if (fallback) weights[fallback] = 1;
    return weights;
  }
  for (const kind of kinds) weights[kind] /= total;
  return weights;
}

export function resolveLootWeights({
  source,
  progress,
  astralChanceBonus = 0,
  available = {},
}: {
  source: LootSource;
  progress: LootProgress;
  astralChanceBonus?: number;
  available?: LootAvailability;
}): LootWeights {
  const weights: LootWeights = { ...LOOT_SOURCE_WEIGHTS[source] };
  const accountMultiplier = lootAccountMultiplier(progress.highestCompletedDifficulty);
  const astralMultiplier = lootDepthMultiplier("astral", progress.depth);
  if (astralMultiplier > 0 && available.astral !== false && available.basic !== false) {
    const transfer = weights.basic * clamp(astralChanceBonus, 0, 1);
    weights.basic -= transfer;
    weights.astral += transfer;
  }
  for (const kind of PREMIUM_LOOT_KINDS) {
    weights[kind] *=
      (kind === "astral" ? astralMultiplier : lootDepthMultiplier(kind, progress.depth)) * accountMultiplier;
  }
  return normalizeLootWeights(weights, available);
}

function requireLootKind<T extends string>(selected: T | undefined): T {
  if (selected === undefined) throw new Error("Cannot select from an empty loot pool");
  return selected;
}

function lootGroupWeights(weights: LootWeights): Record<LootGroup, number> {
  return {
    card: weights.card,
    gear: weights.basic + weights.astral + weights.unique,
    boon: weights.boon,
    trinket: weights.trinket,
  };
}

const LOOT_GROUPS: readonly LootGroup[] = ["card", "gear", "boon", "trinket"];
const LOOT_GEAR_RARITIES: readonly LootGearRarity[] = ["basic", "astral", "unique"];

export function rollLootGroup(weights: LootWeights, rng: () => number): LootGroup {
  const groups = lootGroupWeights(weights);
  return requireLootKind(pickWeighted(LOOT_GROUPS, (group) => groups[group], rng));
}

function gearRarityWeights(weights: LootWeights, available: LootAvailability): LootWeights {
  return normalizeLootWeights(
    { ...weights, card: 0, boon: 0, trinket: 0 },
    { ...available, card: false, boon: false, trinket: false },
  );
}

export function rollLootGearRarity(
  weights: LootWeights,
  rng: () => number,
  available: LootAvailability = {},
): LootGearRarity {
  const eligible = gearRarityWeights(weights, available);
  return requireLootKind(pickWeighted(LOOT_GEAR_RARITIES, (rarity) => eligible[rarity], rng));
}

/** A report cell rolls the same group and rarity distributions for every simulated screen. */
export function prepareLootRolls(weights: LootWeights) {
  const groups = lootGroupWeights(weights);
  const group = prepareWeightedPicker(LOOT_GROUPS, (kind) => groups[kind]);
  const prepareRarity = (available: LootAvailability) => {
    const eligible = gearRarityWeights(weights, available);
    return prepareWeightedPicker(LOOT_GEAR_RARITIES, (rarity) => eligible[rarity]);
  };
  const allRarities = prepareRarity({});
  const ordinaryRarities = prepareRarity({ unique: false });
  return {
    group: (rng: () => number) => requireLootKind(group(rng)),
    gearRarity: (rng: () => number, uniqueAvailable: boolean) =>
      requireLootKind((uniqueAvailable ? allRarities : ordinaryRarities)(rng)),
  };
}
