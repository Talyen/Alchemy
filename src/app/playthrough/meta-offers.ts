import {
  equipGear as equipOwnedGear,
  equipTrinket,
  applyCurrencyToGear,
  salvageGear,
} from "@/features/alchemy/shared/stores/commands/gear-commands";
import { type GameSession } from "@/features/alchemy/shared/stores/session/game-session-types";
import { readGearState } from "@/features/alchemy/shared/stores/session/gear-store";
import { purchaseTalent } from "@/features/alchemy/shared/stores/commands/navigation-commands";
import { readProfileStore } from "@/features/alchemy/shared/stores/session/profile-store";
import { readActiveRun, readRunProfile } from "@/features/alchemy/shared/stores/session/run-reads";
import {
  bondCompanion,
  completeResearch,
  constructBuilding,
  plantFarm,
} from "@/features/alchemy/shared/stores/commands/meta-commands";
import {
  canUnlockTalent,
  isCharacterUnlocked,
  isGameModeUnlocked,
  isProgressionFeatureUnlocked,
  talentPool,
} from "@/lib/game-data";
import {
  canApplyCraftingCurrency,
  CRAFTING_CURRENCY_LIST,
  equipGear,
  flattenGearInventories,
  GEAR_SLOTS,
  gearDefinitions,
  isGearCompatibleWithLoadoutSlot,
  type GearInstance,
} from "@/lib/gear";
import { canBondCompanion, companionTierItems } from "@/lib/homestead/companions";
import { buildings, farmPlots, researchUpgrades } from "@/lib/homestead/data";
import { canUpgradeTierItem } from "@/lib/homestead/upgrades";
import type { createSeededRng } from "@/lib/rng";
import { scoreStrategyKeyword } from "./archetype-policy";
import type { OfferChoice } from "./choice-catalog";
import type { createPlaythroughController } from "./controller";
import type { CareerConfig } from "./types";

interface MetaOfferContext {
  config: CareerConfig;
  flow: ReturnType<typeof createPlaythroughController>["flow"];
  offer: OfferChoice;
  crafted: Set<string>;
  craftingRandom: ReturnType<typeof createSeededRng>;
}

export function offerMetaChoices(
  { config, flow, offer, crafted, craftingRandom }: MetaOfferContext,
  gameSession: GameSession,
): void {
  const profile = readRunProfile(gameSession);
  const keywordAffinity = (keyword: Parameters<typeof scoreStrategyKeyword>[2]) =>
    scoreStrategyKeyword(config.policy, config.hero, keyword, readActiveRun(gameSession).runDeck);
  const finished = readProfileStore(gameSession).finishedRunCharacters;
  if (!isCharacterUnlocked(config.hero, finished) || !isGameModeUnlocked(config.mode, finished))
    throw new Error(
      "Unsupported configuration: hero or mode is locked; use an explicitly labeled fixture or earn the unlock",
    );
  if (isProgressionFeatureUnlocked("homestead", finished)) {
    const { discoveredCardIds } = readProfileStore(gameSession);
    for (const item of buildings)
      if (canUpgradeTierItem(item, profile.constructedBuildings[item.id], profile.materialInventory))
        offer("building", item.id, 4, () => constructBuilding(item.id, gameSession));
    for (const item of farmPlots)
      if (canUpgradeTierItem(item, profile.plantedFarms[item.id], profile.materialInventory))
        offer("farm", item.id, 3, () => plantFarm(item.id, gameSession));
    for (const item of researchUpgrades)
      if (canUpgradeTierItem(item, profile.completedResearch[item.id], profile.materialInventory))
        offer("research", item.id, 3, () => completeResearch(item.id, gameSession));
    for (const item of companionTierItems)
      if (canBondCompanion(item, discoveredCardIds, profile.bondedCompanions, profile.materialInventory))
        offer("bond", item.id, 3, () => bondCompanion(item.id, gameSession));
  }
  if (isProgressionFeatureUnlocked("talents", finished)) {
    for (const talent of talentPool)
      if (canUnlockTalent(talent.keywordId, talent.id, profile.talentXP, profile.unlockedTalents).ok)
        offer("talent", talent.id, 3 + keywordAffinity(talent.keywordId), () =>
          purchaseTalent(talent.keywordId, talent.id, gameSession),
        );
  }
  const gear = readGearState(gameSession);
  const inventory = flattenGearInventories(gear.inventories);
  const loadout = gear.loadouts[config.hero];
  const gearScore = (item: GearInstance) => 1 + item.affixes.reduce((sum, affix) => sum + Math.max(0, affix.value), 0);
  const scoreById = new Map<string, number>();
  const bestByDefinition = new Map<string, number>();
  for (const item of inventory) {
    const score = gearScore(item);
    if (!scoreById.has(item.instanceId)) scoreById.set(item.instanceId, score);
    if (score > (bestByDefinition.get(item.definitionId) ?? -Infinity)) bestByDefinition.set(item.definitionId, score);
  }
  const loadoutScore = (value: typeof loadout) =>
    Object.values(value).reduce((sum, id) => sum + (id === null ? 0 : (scoreById.get(id) ?? 0)), 0);
  const currentScore = loadoutScore(loadout);
  const heroEquipped = new Set(Object.values(loadout));
  for (const item of inventory) {
    const definition = gearDefinitions[item.definitionId];
    if (!definition) continue;
    if (!heroEquipped.has(item.instanceId)) {
      for (const slot of GEAR_SLOTS) {
        if (
          isGearCompatibleWithLoadoutSlot(definition, slot, loadout, inventory) &&
          loadoutScore(equipGear(gear.loadouts, config.hero, slot, item, inventory)[config.hero]) > currentScore
        )
          offer("equip", `${slot}:${item.instanceId}`, 2, () => equipOwnedGear(config.hero, slot, item, gameSession));
      }
    }
    for (const currency of CRAFTING_CURRENCY_LIST)
      if (
        !crafted.has(item.instanceId) &&
        gear.craftingCurrencies[currency.id] > 0 &&
        canApplyCraftingCurrency(currency.id, item)
      )
        offer("craft", `${currency.id}:${item.instanceId}`, 1, () => {
          crafted.add(item.instanceId);
          return applyCurrencyToGear(currency.id, item.instanceId, { rng: craftingRandom }, gameSession);
        });
  }
  const equipped = new Set(Object.values(gear.loadouts).flatMap((slots) => Object.values(slots)));
  for (const item of gear.inventories[config.hero]) {
    if (!equipped.has(item.instanceId) && (bestByDefinition.get(item.definitionId) ?? -Infinity) > gearScore(item))
      offer("salvage", item.instanceId, 1, () => salvageGear(item.instanceId, gameSession));
  }
  if (!gear.equippedTrinkets[config.hero])
    for (const id of gear.ownedTrinketIds)
      offer("equip-trinket", id, 2, () => equipTrinket(config.hero, id, gameSession));
  offer("start", config.mode, 0, () => {
    crafted.clear();
    flow.goToScreen("game-mode-select");
    if (config.mode === "campaign") flow.beginCampaign();
    else if (config.mode === "labyrinth") flow.beginLabyrinth();
    else flow.beginWildwood();
    flow.handleCharacterSelect(config.hero);
  });
}
