import { cloneBattleCard, getStandardPotionPoolView, isPotionCard, type BattleCard } from "@/lib/game-data";
import { CAMPFIRE_POTION_OFFERS } from "@/lib/game-constants";
import { shuffle } from "@/lib/rng";
import { doublePotionPotency } from "./potion-scaling";
import type { EncounterRewardTraitId } from "../content-systems/encounter-traits";

export { preparePotionDistillation, strengthenPotion } from "./potion-scaling";

export type BrewOperation =
  | { kind: "new"; offerIndex: number }
  | { kind: "combine"; indices: [number, number] }
  | { kind: "strengthen"; index: number };
export function hasPotionPair(deck: readonly BattleCard[]): boolean {
  let potions = 0;
  for (const card of deck) if (isPotionCard(card) && ++potions === 2) return true;
  return false;
}

export function getCampfireBrewKind(deck: readonly BattleCard[]): "new" | "combine" {
  return hasPotionPair(deck) ? "combine" : "new";
}

const DEFENSIVE_POTION_IDS: ReadonlySet<string> = new Set(["health-potion", "stoneskin-potion", "panacea-potion"]);

export function createCampfirePotionOffers(rng: () => number): BattleCard[] {
  const pool = shuffle(getStandardPotionPoolView(), rng);
  const defensiveIndex = pool.findIndex((card) => DEFENSIVE_POTION_IDS.has(card.id));
  if (defensiveIndex > 0) {
    const defensive = pool[defensiveIndex]!;
    pool.copyWithin(1, 0, defensiveIndex);
    pool[0] = defensive;
  }
  pool.length = Math.min(pool.length, CAMPFIRE_POTION_OFFERS);
  for (let index = 0; index < pool.length; index++) pool[index] = cloneBattleCard(pool[index]!);
  return pool;
}

export function applyStrongSpiritsToPotions(
  potions: BattleCard[],
  modifiers: readonly EncounterRewardTraitId[] = [],
): BattleCard[] {
  return modifiers.includes("strong-spirits") ? potions.map(doublePotionPotency) : potions;
}

/** Initial visits and save repair use the same shelf recipe and modifier order. */
export function createAlchemistBrewOffers(
  rng: () => number,
  modifiers: readonly EncounterRewardTraitId[] = [],
): BattleCard[] {
  return applyStrongSpiritsToPotions(createCampfirePotionOffers(rng), modifiers);
}
