import { CAMPFIRE_HEAL_FRACTION } from "./game-constants";
import { combineTrinketEffectIds, getTrinketEffectValue } from "./trinkets";

/** The healing bonus raises an existing brew heal; it never creates one. */
export function getCampfireBrewHealing(
  runBoons: readonly string[],
  equippedTrinketId: string | null,
  healingBonus: number,
): number {
  const healing = getTrinketEffectValue(combineTrinketEffectIds(runBoons, equippedTrinketId), "healOnCampfireBrew");
  return healing > 0 ? healing + healingBonus : 0;
}

export function getCampfireRestHealth(
  currentHealth: number,
  maxHealth: number,
  healFraction: number = CAMPFIRE_HEAL_FRACTION,
  healingBonus = 0,
): number {
  return Math.min(maxHealth, currentHealth + Math.round(maxHealth * healFraction) + healingBonus);
}
