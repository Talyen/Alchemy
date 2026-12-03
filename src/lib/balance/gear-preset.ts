import { resolveLootWeights } from "@/lib/loot";
import { characters, type CharacterId } from "@/lib/game-data";
import {
  addAffixRollEffects,
  getGearInstanceAffixes,
  gearDefinitions,
  generateLootGearChoices,
  gearBaseItemList,
  GEAR_SLOTS,
  isGearHandPairCompatible,
  type GearBaseItemDefinition,
  type GearSlot,
} from "@/lib/gear";
import { createEmptyGearEffectManifest, type GearEffectManifest } from "@/lib/gear/gear-effect-manifest";
import { pickRandom } from "@/lib/rng";
import type { TalentPreset } from "./simulator-types";

const MID_GEAR_SLOTS: GearSlot[] = ["main-hand", "body"];

// Late-campaign probe roll for typical sim gear. Both the typical loadout and
// the gear-ablation sweep use this so gear deltas stay comparable. Tier depth
// is intentionally not used here: mid/late sims probe the same loot curve.
export const SIM_GEAR_ROLL_DEPTH = 24;
export const SIM_GEAR_ROLL_SOURCE = "mystery" as const;

const SIM_GEAR_INSTANCE_ID = () => "sim-gear";
const NO_OWNED_UNIQUES: ReadonlySet<string> = new Set();

function slotsForPreset(preset: TalentPreset): readonly GearSlot[] {
  if (preset === "early") return [];
  if (preset === "mid") return MID_GEAR_SLOTS;
  return GEAR_SLOTS;
}

const SLOT_POOL_CACHE = new Map<string, readonly GearBaseItemDefinition[]>();

function poolForSlot(
  characterId: CharacterId,
  slot: GearSlot,
  mainHand: GearBaseItemDefinition | undefined,
): readonly GearBaseItemDefinition[] {
  const key = `${characterId}:${slot}:${slot === "off-hand" ? mainHand?.slotRule : ""}`;
  let pool = SLOT_POOL_CACHE.get(key);
  if (!pool) {
    const keywords = characters[characterId].keywords;
    const inSlot: GearBaseItemDefinition[] = [];
    const affinity: GearBaseItemDefinition[] = [];
    for (const item of gearBaseItemList) {
      if (!item.compatibleSlots.includes(slot)) continue;
      if (slot === "off-hand" && !isGearHandPairCompatible(mainHand, item)) continue;
      inSlot.push(item);
      if (keywords.length > 0 && item.affinityKeywords.some((keyword) => keywords.includes(keyword)))
        affinity.push(item);
    }
    pool = affinity.length > 0 ? affinity : inSlot;
    SLOT_POOL_CACHE.set(key, pool);
  }
  return pool;
}

export function buildTypicalGearEffects(
  characterId: CharacterId,
  preset: TalentPreset,
  rng: () => number,
  astralChanceBonus = 0,
): GearEffectManifest {
  const slots = slotsForPreset(preset);
  if (slots.length === 0) return createEmptyGearEffectManifest();

  const keywords = characters[characterId].keywords;
  const weights = resolveLootWeights({
    source: SIM_GEAR_ROLL_SOURCE,
    progress: { depth: SIM_GEAR_ROLL_DEPTH, highestCompletedDifficulty: null },
    astralChanceBonus,
  });
  const effects = createEmptyGearEffectManifest();
  let mainHand: GearBaseItemDefinition | undefined;

  for (const slot of slots) {
    const pool = poolForSlot(characterId, slot, mainHand);
    const chosen = pickRandom(pool, rng);
    if (!chosen) continue;
    const instance = generateLootGearChoices(
      1,
      rng,
      weights,
      NO_OWNED_UNIQUES,
      [chosen.id],
      false,
      SIM_GEAR_INSTANCE_ID,
      keywords,
    )[0];
    if (!instance) continue;
    addAffixRollEffects(effects, getGearInstanceAffixes(instance), gearDefinitions[instance.definitionId]!.rarity);
    if (slot === "main-hand") mainHand = chosen;
  }

  return effects;
}
