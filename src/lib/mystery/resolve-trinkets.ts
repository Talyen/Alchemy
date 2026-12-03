import { isLootEligible, type LootProgress } from "@/lib/loot";
import { trinketLibrary } from "@/lib/game-data";
import { gearBaseItemList } from "@/lib/gear/base-items";
import { hashStringToUint32 } from "@/lib/rng";

import type { MysteryEffect, MysteryEvent } from "./types";

function mysteryTrinketFallbackEffect(seed: string): Extract<MysteryEffect, { kind: "gainGeneratedGear" }> {
  const baseItem = gearBaseItemList[hashStringToUint32(seed) % gearBaseItemList.length];
  if (!baseItem) throw new Error("gearBaseItemList is empty");
  return { kind: "gainGeneratedGear", baseItemId: baseItem.id, astral: true };
}

function claimNamedBoon(id: string, owned: ReadonlySet<string>, claimedInChoice: Set<string>): boolean {
  if (owned.has(id) || claimedInChoice.has(id)) return false;
  claimedInChoice.add(id);
  return true;
}

export function resolveMysteryEventTrinkets(event: MysteryEvent, ownedTrinketIds: readonly string[]): MysteryEvent {
  const owned = new Set(ownedTrinketIds);
  return {
    ...event,
    choices: event.choices.map((choice, choiceIndex) => {
      let claimed: Set<string> | undefined;
      return {
        ...choice,
        effects: choice.effects.map((effect, effectIndex) => {
          if (effect.kind !== "gainTrinket") return effect;
          claimed ??= new Set();
          if (claimNamedBoon(effect.trinketId, owned, claimed)) return effect;
          return mysteryTrinketFallbackEffect(`${event.id}:${choiceIndex}:${effectIndex}`);
        }),
      };
    }),
  };
}

export function mysteryLootEligibility(progress: LootProgress, ownedTrinketIds: readonly string[]) {
  if (isLootEligible("astral", progress.depth)) return (_event: MysteryEvent) => true;
  const owned = new Set(ownedTrinketIds);
  let available = 0;
  for (const entry of trinketLibrary) if (!owned.has(entry.id)) available++;
  return (event: MysteryEvent): boolean =>
    event.choices.every((choice) => {
      let claimed: Set<string> | undefined;
      for (const effect of choice.effects) {
        if (effect.kind !== "gainTrinket") continue;
        claimed ??= new Set();
        if (!claimNamedBoon(effect.trinketId, owned, claimed) || claimed.size > available) return false;
      }
      return true;
    });
}

export function isMysteryLootEligible(
  event: MysteryEvent,
  progress: LootProgress,
  ownedTrinketIds: readonly string[],
): boolean {
  return mysteryLootEligibility(progress, ownedTrinketIds)(event);
}
