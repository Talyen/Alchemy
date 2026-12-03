import { cardLibrary, companionLibrary, type CompanionId } from "@/lib/game-data";
import { scaledMaterialCosts } from "./data-builders";
import { canUpgradeTierItem } from "./upgrades";
import type { MaterialInventory } from "./types";
import type { TieredItem } from "./tiers";

export const COMPANION_BOND_TIERS = Object.freeze(
  scaledMaterialCosts({ food: 10 }, 3).map((cost) => Object.freeze(cost)),
);

export const COMPANION_MAX_TIER = COMPANION_BOND_TIERS.length;

const companionTiers = Object.freeze(COMPANION_BOND_TIERS.map((cost) => Object.freeze({ cost })));

export const companionTierItems: ReadonlyArray<TieredItem<CompanionId>> = Object.freeze(
  Object.values(companionLibrary).map(({ id }) => Object.freeze({ id, tiers: companionTiers })),
);

const companionSummonCardIdByCompanion = new Map<CompanionId, string>();
for (const card of cardLibrary) {
  for (const effect of card.effects) {
    if (effect.kind === "summon-companion") {
      companionSummonCardIdByCompanion.set(effect.companionId, card.id);
    }
  }
}

export function isCompanionDiscovered(companionId: CompanionId, discoveredCardIds: readonly string[]): boolean {
  const cardId = companionSummonCardIdByCompanion.get(companionId);
  return cardId !== undefined && discoveredCardIds.includes(cardId);
}

export function canBondCompanion(
  item: TieredItem<CompanionId>,
  discoveredCardIds: readonly string[],
  bondedCompanions: Record<string, number>,
  inventory: MaterialInventory,
): boolean {
  return (
    isCompanionDiscovered(item.id, discoveredCardIds) &&
    canUpgradeTierItem(item, bondedCompanions[item.id] ?? 0, inventory)
  );
}
