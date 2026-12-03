import { describe, expect, it } from "vitest";
import {
  combineTrinketEffectIds,
  computeTrinketManifest,
  defaultTrinketEffects,
  getTrinketEffectValue,
} from "@/lib/trinkets";

describe("Trinket manifests", () => {
  it("retains the neutral fields used by saved battles", () => {
    expect(defaultTrinketEffects).toMatchObject({
      tatteredPagesBurnDrawChance: 0,
      brassCenserProcChance: 0,
      firstBurnDoubled: false,
      boneCharmHealOnKill: 0,
      forgeStunThreshold: 0,
      forgeStunAmount: 0,
      frozenHeartDamage: 0,
      ironwoodBucklerThornsOnBlock: 0,
      runicQuillDrawOnConsume: 0,
      sinEaterHealOnHarmfulStatusRemove: 0,
      vanguardCrestForgeOnBlockAbsorb: 0,
      parasiticBloomLeechChance: 0,
      cutpurseGoldChance: 0,
      wishingWellGoldOnWish: 0,
      plagueDoctorPoisonCleanse: 0,
      mortarPestlePoisonOnPotionUse: 0,
      sunderingArmorPiercing: 0,
      resonantChimeCardsRequired: 0,
      resonantChimeMana: 0,
      smugglersMapGoldBonus: 0,
      grovesFavorThornsOnHealthRestore: 0,
      merchantsFavorDiscount: 0,
      companionDamageBonus: 0,
      freezeDurationExtension: 0,
      thunderstoneDamageOnStun: 0,
      luckyCloverGoldChance: 0,
    });
    expect(Object.values(defaultTrinketEffects).every((value) => value === 0 || value === false)).toBe(true);
  });

  it("combines a boolean Boon and a numeric Boon without sharing mutable defaults", () => {
    const manifest = computeTrinketManifest(["meteorite", "tattered-pages"]);
    expect(manifest).toEqual({ ...defaultTrinketEffects, firstBurnDoubled: true, tatteredPagesBurnDrawChance: 10 });
    manifest.firstBurnDoubled = false;
    manifest.tatteredPagesBurnDrawChance = 99;
    expect(computeTrinketManifest(["meteorite", "tattered-pages"]).tatteredPagesBurnDrawChance).toBe(10);
    expect(computeTrinketManifest([])).toEqual(defaultTrinketEffects);
    expect(defaultTrinketEffects.firstBurnDoubled).toBe(false);
  });

  it("ignores missing and inherited IDs while retaining valid effects", () => {
    expect(computeTrinketManifest([])).toEqual(defaultTrinketEffects);
    expect(computeTrinketManifest(["missing", "constructor", "__proto__"])).toEqual(defaultTrinketEffects);
    expect(
      computeTrinketManifest(["missing", "brass-censer", "toString", "tattered-pages", "sundering-charm"]),
    ).toEqual({
      ...defaultTrinketEffects,
      brassCenserProcChance: 20,
      tatteredPagesBurnDrawChance: 10,
      sunderingArmorPiercing: 2,
    });
  });

  it("gives an equipped Trinket and its matching Boon one shared effect", () => {
    const ids = ["brass-censer"];
    const boon = computeTrinketManifest(combineTrinketEffectIds(ids, null));
    expect(computeTrinketManifest(combineTrinketEffectIds([], ids[0]!))).toEqual(boon);
    expect(combineTrinketEffectIds(ids, ids[0]!)).toEqual(ids);
    expect(computeTrinketManifest([ids[0]!, ids[0]!])).toEqual(boon);
    expect(combineTrinketEffectIds(ids, "meteorite")).toEqual(["brass-censer", "meteorite"]);
    expect(ids).toEqual(["brass-censer"]);
  });

  it("reads a single field without building the manifest", () => {
    const ids = ["missing", "brass-censer", "constructor"];
    expect(getTrinketEffectValue(ids, "brassCenserProcChance")).toBe(computeTrinketManifest(ids).brassCenserProcChance);
    expect(getTrinketEffectValue(ids, "brassCenserProcChance")).toBe(20);
    expect(getTrinketEffectValue([], "merchantsFavorDiscount")).toBe(0);
    expect(getTrinketEffectValue(["merchants-favor"], "merchantsFavorDiscount")).toBe(7);
  });
});
