import { LABYRINTH_REWARD_CONFIG } from "@/lib/game-constants";
import { applyRewardFindBonus } from "@/lib/homestead/material-rewards";
import { getTrinketEffectValue } from "@/lib/trinkets";
import type { BattleSnapshot } from "@/lib/battle";
import type { EncounterRewardTraitId } from "@/lib/content-systems/encounter-traits";
import { CONTENT_SYSTEMS, type ContentSystemId } from "@/lib/content-systems/types";

interface VictoryGoldInput {
  battleState: Pick<BattleSnapshot, "gold"> & { flags?: Pick<BattleSnapshot["flags"], "goldSpentOnCards"> };
  purseGold: number;
  runBoons: string[];
  gold: number;
  eliteBonus: number;
  generousBonus: number;
  bossBonus: number;
  talentGoldPerCombat: number;
  goldMultiplier: number;
  goldFindBonus?: number;
}

interface VictoryGoldResult {
  earnedBeforeMultiplier: number;
  persistedGold: number;
}

const COMPANION_REWARD_TRAITS: readonly EncounterRewardTraitId[] = [
  "companion",
  "fletched",
  "wishkeeper",
  "kindred-spoils",
];

export const shouldGrantCompanionReward = (modifiers: EncounterRewardTraitId[]): boolean =>
  COMPANION_REWARD_TRAITS.some((id) => modifiers.includes(id));

export const shouldGrantAlchemistReward = (modifiers: EncounterRewardTraitId[]): boolean =>
  modifiers.includes("alchemist");

export function getActiveRewardModifiersForContentSystem(
  contentSystemType: ContentSystemId,
  modifiers: EncounterRewardTraitId[],
): EncounterRewardTraitId[] {
  return contentSystemType === CONTENT_SYSTEMS.CAMPAIGN ? [] : modifiers;
}

export function getGenerousGoldBonus(modifiers: EncounterRewardTraitId[], gold: number): number {
  return modifiers.includes("generous") ? Math.round(gold * LABYRINTH_REWARD_CONFIG.generousGoldBonusFraction) : 0;
}

export function getWellProvisionedHealing(modifiers: EncounterRewardTraitId[], maxHealth: number): number {
  return modifiers.includes("wellProvisioned")
    ? Math.max(1, Math.round(maxHealth * LABYRINTH_REWARD_CONFIG.wellProvisionedHealFraction))
    : 0;
}

export function computeVictoryGold({
  battleState,
  purseGold,
  runBoons,
  gold,
  eliteBonus,
  generousBonus,
  bossBonus,
  talentGoldPerCombat,
  goldMultiplier,
  goldFindBonus = 0,
}: VictoryGoldInput): VictoryGoldResult {
  // Multiply earned Gold only. Subtract the actual payment from the purse after
  // scaling so a spending card cannot make paid Gold reappear at victory.
  const goldSpent = battleState.flags?.goldSpentOnCards ?? 0;
  const inCombatGold = Math.max(0, battleState.gold - purseGold + goldSpent);
  const rewardGold = gold + eliteBonus + bossBonus + generousBonus;
  const earnedBeforeMultiplier =
    inCombatGold + rewardGold + talentGoldPerCombat + getTrinketEffectValue(runBoons, "smugglersMapGoldBonus");
  const eligiblePayout = Math.round(rewardGold * goldMultiplier);
  const findBonus = applyRewardFindBonus(eligiblePayout, goldFindBonus) - eligiblePayout;
  return {
    earnedBeforeMultiplier,
    persistedGold: Math.min(
      Number.MAX_SAFE_INTEGER,
      Math.max(0, purseGold - goldSpent + Math.round(earnedBeforeMultiplier * goldMultiplier) + findBonus),
    ),
  };
}
