import { describe, expect, it } from "vitest";
import { hasAffordableHomesteadUpgrade } from "@/lib/homestead/affordability";
import { buildings, farmPlots, researchUpgrades } from "@/lib/homestead/data";
import { emptyInventory } from "@/lib/homestead/inventory";
import { getTalentsForKeyword, hasUnspentTalentPoint } from "@/lib/game-data";

const RICH = { wood: 999, iron: 999, herbs: 999, food: 999, gems: 999, stone: 0, hide: 0 };

function freshProgress() {
  return {
    materialInventory: RICH,
    constructedBuildings: {},
    plantedFarms: {},
    completedResearch: {},
    bondedCompanions: {},
    discoveredCardIds: [] as string[],
  };
}

it("hasUnspentTalentPoint signals spendable points without offering nonexistent Talents after a tree is complete", () => {
  expect(hasUnspentTalentPoint({}, {})).toBe(false);
  const talentXP = { physical: 1_000_000 };
  expect(hasUnspentTalentPoint(talentXP, {})).toBe(true);
  expect(
    hasUnspentTalentPoint(talentXP, {
      physical: getTalentsForKeyword("physical").map((talent) => talent.id),
    }),
  ).toBe(false);
});

describe("hasAffordableHomesteadUpgrade", () => {
  it("is true for a fresh homestead with stocked materials", () => {
    expect(hasAffordableHomesteadUpgrade(freshProgress())).toBe(true);
  });

  it("is false with an empty inventory and nothing discovered", () => {
    expect(
      hasAffordableHomesteadUpgrade({
        ...freshProgress(),
        materialInventory: emptyInventory(),
      }),
    ).toBe(false);
  });

  it("shows the badge for a discovered Companion when its next Bond is affordable", () => {
    const progress = {
      ...freshProgress(),
      constructedBuildings: Object.fromEntries(buildings.map((b) => [b.id, b.tiers.length])),
      plantedFarms: Object.fromEntries(farmPlots.map((f) => [f.id, f.tiers.length])),
      completedResearch: Object.fromEntries(researchUpgrades.map((r) => [r.id, r.tiers.length])),
      bondedCompanions: { wolf: 2 },
      materialInventory: { ...RICH, food: 30 },
    };
    expect(hasAffordableHomesteadUpgrade(progress)).toBe(false);
    progress.discoveredCardIds.push("wolf-companion");
    expect(hasAffordableHomesteadUpgrade(progress)).toBe(true);
    expect(
      hasAffordableHomesteadUpgrade({ ...progress, materialInventory: { ...progress.materialInventory, food: 29 } }),
    ).toBe(false);
    expect(hasAffordableHomesteadUpgrade({ ...progress, bondedCompanions: { wolf: 3 } })).toBe(false);
  });
});
