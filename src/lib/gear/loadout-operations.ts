import { gearDefinitions } from "./definitions";
import {
  createEmptyGearLoadouts,
  GEAR_CHARACTER_IDS,
  GEAR_SLOTS,
  type GearDefinition,
  type GearCharacterId,
  type GearInstance,
  type GearLoadouts,
  type GearSlot,
} from "./types";

function resolveEquippedDefinitionAt(
  inventory: GearInstance[],
  loadout: GearLoadouts[GearCharacterId],
  slot: GearSlot,
): GearDefinition | undefined {
  const instanceId = loadout[slot];
  if (!instanceId) return undefined;
  const instance = inventory.find((item) => item.instanceId === instanceId);
  return instance ? gearDefinitions[instance.definitionId] : undefined;
}

type HandItem = Pick<GearDefinition, "slotRule">;
type HandSlot = "main-hand" | "off-hand";
type HandPairResolution = "compatible" | "reject" | HandSlot;

/** Equip preserves the incoming hand; save repair preserves main-hand. Quiver requirements cannot be displaced. */
function resolveHandPair(
  mainHand: HandItem | undefined,
  offHand: HandItem | undefined,
  incomingSlot?: HandSlot,
): HandPairResolution {
  if (offHand?.slotRule === "quiver" && mainHand?.slotRule !== "ranged") {
    return incomingSlot ? "reject" : "off-hand";
  }
  if (mainHand?.slotRule === "ranged" && offHand && offHand.slotRule !== "quiver") {
    return incomingSlot === "off-hand" ? "reject" : "off-hand";
  }
  if (mainHand?.slotRule === "two-handed" && offHand) {
    return incomingSlot === "off-hand" ? "main-hand" : "off-hand";
  }
  return "compatible";
}

/** Whether both hands can stay equipped without displacing either item. */
export function isGearHandPairCompatible(mainHand: HandItem | undefined, offHand: HandItem | undefined): boolean {
  return resolveHandPair(mainHand, offHand) === "compatible";
}

function resolveLoadoutEquip(
  definition: GearDefinition,
  slot: GearSlot,
  characterLoadout: GearLoadouts[GearCharacterId],
  inventory: GearInstance[],
): HandPairResolution {
  if (!definition.compatibleSlots.includes(slot)) return "reject";
  if (slot !== "main-hand" && slot !== "off-hand") return "compatible";
  return resolveHandPair(
    slot === "main-hand" ? definition : resolveEquippedDefinitionAt(inventory, characterLoadout, "main-hand"),
    slot === "off-hand" ? definition : resolveEquippedDefinitionAt(inventory, characterLoadout, "off-hand"),
    slot,
  );
}

export function isGearCompatibleWithLoadoutSlot(
  definition: GearDefinition,
  slot: GearSlot,
  characterLoadout: GearLoadouts[GearCharacterId],
  inventory: GearInstance[],
): boolean {
  return resolveLoadoutEquip(definition, slot, characterLoadout, inventory) !== "reject";
}

/** Automatic acquisition must neither replace a slot nor displace the other hand. */
export function findEmptyGearSlot(
  definition: GearDefinition,
  characterLoadout: GearLoadouts[GearCharacterId],
  inventory: GearInstance[],
): GearSlot | null {
  return (
    GEAR_SLOTS.find(
      (slot) =>
        !characterLoadout[slot] && resolveLoadoutEquip(definition, slot, characterLoadout, inventory) === "compatible",
    ) ?? null
  );
}

export function pruneOrphanGearLoadouts(inventory: GearInstance[], loadouts: GearLoadouts): GearLoadouts {
  const definitionById = new Map<string, GearDefinition | undefined>();
  for (const item of inventory) definitionById.set(item.instanceId, gearDefinitions[item.definitionId]);
  const next = createEmptyGearLoadouts();
  const seen = new Set<string>();

  for (const characterId of GEAR_CHARACTER_IDS) {
    for (const slot of GEAR_SLOTS) {
      const instanceId = loadouts[characterId][slot];
      const definition = instanceId ? definitionById.get(instanceId) : undefined;
      if (instanceId && definition && !seen.has(instanceId) && definition.compatibleSlots.includes(slot)) {
        next[characterId][slot] = instanceId;
        seen.add(instanceId);
      }
    }
    const mainHand = definitionById.get(next[characterId]["main-hand"] ?? "");
    const offHand = definitionById.get(next[characterId]["off-hand"] ?? "");
    if (!isGearHandPairCompatible(mainHand, offHand)) {
      // Release rejected references so they cannot reserve another hero's item.
      seen.delete(next[characterId]["off-hand"]!);
      next[characterId]["off-hand"] = null;
    }
  }

  return next;
}

export function equipGear(
  loadouts: GearLoadouts,
  characterId: GearCharacterId,
  slot: GearSlot,
  instance: GearInstance,
  inventory: GearInstance[],
): GearLoadouts {
  // Resolve the current inventory item before checking hand displacement;
  // a stale caller's definition must not unequip unrelated equipment.
  const owned = inventory.find((item) => item.instanceId === instance.instanceId);
  const definition = owned ? gearDefinitions[owned.definitionId] : undefined;
  if (!definition) return loadouts;
  const resolution = resolveLoadoutEquip(definition, slot, loadouts[characterId], inventory);
  if (resolution === "reject") return loadouts;

  const next = removeGearFromLoadouts(loadouts, instance.instanceId);
  const characterLoadout = { ...next[characterId], [slot]: instance.instanceId };
  if (resolution !== "compatible") characterLoadout[resolution] = null;
  next[characterId] = characterLoadout;
  return pruneOrphanGearLoadouts(inventory, next);
}

export function unequipGear(
  loadouts: GearLoadouts,
  characterId: GearCharacterId,
  slot: GearSlot,
  inventory: GearInstance[],
): GearLoadouts {
  return pruneOrphanGearLoadouts(inventory, {
    ...loadouts,
    [characterId]: { ...loadouts[characterId], [slot]: null },
  });
}

function removeGearFromLoadouts(loadouts: GearLoadouts, instanceId: string): GearLoadouts {
  const next = { ...loadouts };
  for (const characterId of GEAR_CHARACTER_IDS) {
    const original = loadouts[characterId];
    for (const slot of GEAR_SLOTS) {
      if (original[slot] !== instanceId) continue;
      if (next[characterId] === original) next[characterId] = { ...original };
      next[characterId][slot] = null;
    }
  }
  return next;
}
