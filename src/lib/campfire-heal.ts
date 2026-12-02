import { CAMPFIRE_HEAL_FRACTION } from "./game-constants";
import { combineTrinketEffectIds, getTrinketEffectValue } from "./trinkets";

export function getCampfireBrewHealing(runBoons: readonly string[], equippedTrinketId: string | null): number {
  return getTrinketEffectValue(combineTrinketEffectIds(runBoons, equippedTrinketId), "healOnCampfireBrew");
}

export function getCampfireRestHealth(
  currentHealth: number,
  maxHealth: number,
  healFraction: number = CAMPFIRE_HEAL_FRACTION,
  healingBonus = 0,
): number {
  return Math.min(maxHealth, currentHealth + Math.round(maxHealth * healFraction) + healingBonus);
}
