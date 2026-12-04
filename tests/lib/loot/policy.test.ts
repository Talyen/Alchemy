import { describe, expect, it } from "vitest";
import { createSeededRng } from "@/lib/rng";
import { LOOT_DEPTH_CURVES, LOOT_SOURCE_WEIGHTS } from "@/lib/game-constants";
import {
  highestCompletedLootDifficulty,
  isLootEligible,
  lootAccountMultiplier,
  lootDepthMultiplier,
  prepareLootRolls,
  resolveLootWeights,
  rollLootGearRarity,
  rollLootGroup,
  type LootSource,
} from "@/lib/loot";

const sources = Object.keys(LOOT_SOURCE_WEIGHTS) as LootSource[];
const progress = { depth: 24, highestCompletedDifficulty: null };

describe("shared loot policy", () => {
  it("matches live draws and stream position when a report exhausts its Unique pool", () => {
    const liveRng = createSeededRng(1234);
    const reportRng = createSeededRng(1234);
    for (const source of sources) {
      const weights = resolveLootWeights({ source, progress });
      const rolls = prepareLootRolls(weights);
      for (let index = 0; index < 32; index++) {
        const unique = index % 2 === 0;
        expect(rolls.group(reportRng)).toBe(rollLootGroup(weights, liveRng));
        expect(rolls.gearRarity(reportRng, unique)).toBe(rollLootGearRarity(weights, liveRng, { unique }));
      }
    }
    expect(reportRng()).toBe(liveRng());
  });

  it("keeps caller weights and authored source weights unchanged when filtering pools", () => {
    const baseline = resolveLootWeights({ source: "normal", progress });
    const original = { ...baseline };
    const authored = { ...LOOT_SOURCE_WEIGHTS.normal };
    rollLootGearRarity(Object.freeze(baseline), () => 0.5, { basic: false });
    expect(baseline).toEqual(original);
    resolveLootWeights({ source: "normal", progress, available: { basic: false, unique: false } });
    expect(LOOT_SOURCE_WEIGHTS.normal).toEqual(authored);
  });

  it("opens each premium pool at its depth gate and interpolates instead of stepping", () => {
    for (const kind of ["astral", "trinket", "unique"] as const) {
      const [first] = LOOT_DEPTH_CURVES[kind];
      expect(isLootEligible(kind, first.depth - 1), kind).toBe(false);
      expect(lootDepthMultiplier(kind, first.depth), kind).toBe(first.weight);
      const curve = LOOT_DEPTH_CURVES[kind];
      for (let index = 1; index < curve.length; index++) {
        const before = curve[index - 1]!;
        const after = curve[index]!;
        expect(after.depth, `${kind} segment ${index}`).toBeGreaterThan(before.depth);
        expect(lootDepthMultiplier(kind, (before.depth + after.depth) / 2), `${kind} segment ${index}`).toBeCloseTo(
          (before.weight + after.weight) / 2,
        );
      }
      expect(lootDepthMultiplier(kind, 1000), kind).toBe(1);
    }
  });

  it.each(sources)("preserves the full-depth %s baseline and blocks early premiums even with bonuses", (source) => {
    const late = resolveLootWeights({ source, progress });
    for (const kind of Object.keys(late) as Array<keyof typeof late>)
      expect(late[kind]).toBeCloseTo(LOOT_SOURCE_WEIGHTS[source][kind]);
    const early = resolveLootWeights({
      source,
      progress: { depth: 1, highestCompletedDifficulty: "difficulty-3" },
      astralChanceBonus: 1,
    });
    expect(early.astral + early.unique + early.trinket).toBe(0);
    expect(Object.values(early).reduce((sum, value) => sum + value, 0)).toBeCloseTo(1);
  });

  it("uses the account's best clear once and applies the capped multiplier only to premium weights", () => {
    const best = highestCompletedLootDifficulty({
      knight: ["difficulty-1", "difficulty-2"],
      rogue: ["difficulty-3"],
      wizard: ["difficulty-3"],
    });
    expect(best).toBe("difficulty-3");
    expect(
      [null, "difficulty-1", "difficulty-2", "difficulty-3"].map((id) => lootAccountMultiplier(id as typeof best)),
    ).toEqual([1, 1.1, 1.2, 1.3]);
    const weights = resolveLootWeights({
      source: "normal",
      progress: { ...progress, highestCompletedDifficulty: best },
    });
    expect(weights.unique / weights.basic).toBeCloseTo((0.05 * 1.3) / 0.17);
    expect(weights.boon / weights.card).toBeCloseTo(0.1 / 0.55);
  });

  it("converts only the requested fraction of Basic equipment and filters exhausted pools", () => {
    const weights = resolveLootWeights({
      source: "normal",
      progress,
      astralChanceBonus: 0.05,
      available: { unique: false, trinket: false },
    });
    expect(weights.unique + weights.trinket).toBe(0);
    expect(weights.astral / weights.basic).toBeCloseTo((0.07 + 0.17 * 0.05) / (0.17 * 0.95));
    expect(resolveLootWeights({ source: "normal", progress, astralChanceBonus: -1 })).toEqual(
      resolveLootWeights({ source: "normal", progress }),
    );
    expect(resolveLootWeights({ source: "equipment", progress, astralChanceBonus: 10 }).basic).toBe(0);
  });

  it("cannot convert Basic equipment when the Basic pool is unavailable", () => {
    const input = { source: "normal" as const, progress, available: { basic: false } };
    expect(resolveLootWeights({ ...input, astralChanceBonus: 1 })).toEqual(resolveLootWeights(input));
  });

  it("applies depth and account scaling to transferred Astral weight too", () => {
    const weights = resolveLootWeights({
      source: "equipment",
      progress: { depth: 4, highestCompletedDifficulty: "difficulty-3" },
      astralChanceBonus: 0.5,
    });
    // Half the 0.7 Basic weight transfers before Astral's 0.2 depth and 1.3 account factors.
    expect(weights.astral / weights.basic).toBeCloseTo(((0.25 + 0.35) * 0.2 * 1.3) / 0.35);
    expect(weights.unique + weights.trinket).toBe(0);
  });

  it("uses Basic Gear for an empty premium source and cards if no Gear is available", () => {
    const early = { depth: 1, highestCompletedDifficulty: null };
    const basic = resolveLootWeights({ source: "boss", progress: early });
    expect(rollLootGroup(basic, () => 0.999)).toBe("gear");
    expect(rollLootGearRarity(basic, () => 0.999)).toBe("basic");
    const cards = resolveLootWeights({
      source: "boss",
      progress: early,
      available: { basic: false, astral: false, unique: false },
    });
    expect(rollLootGroup(cards, () => 0)).toBe("card");

    // When both basic and card are unavailable, rolls can fall back to astral without throwing
    const astralFallback = rollLootGearRarity(basic, () => 0.5, { basic: false });
    expect(astralFallback).toBe("astral");
  });

  it("selects groups and conditional rarities from the same weights", () => {
    const weights = resolveLootWeights({ source: "normal", progress });
    expect(rollLootGroup(weights, () => 0.54)).toBe("card");
    expect(rollLootGroup(weights, () => 0.6)).toBe("gear");
    expect(rollLootGroup(weights, () => 0.9)).toBe("boon");
    expect(rollLootGroup(weights, () => 0.99)).toBe("trinket");
    expect(rollLootGearRarity(weights, () => 0.1)).toBe("basic");
    expect(rollLootGearRarity(weights, () => 0.7)).toBe("astral");
    expect(rollLootGearRarity(weights, () => 0.99)).toBe("unique");
    expect(rollLootGearRarity(weights, () => 0.99, { unique: false })).toBe("astral");
  });

  it("leaves Boss rewards unchanged by Astral bonuses, which transfer Basic weight only", () => {
    const plain = resolveLootWeights({ source: "boss", progress });
    const boosted = resolveLootWeights({ source: "boss", progress, astralChanceBonus: 1 });
    expect(boosted).toEqual(plain);
  });

  it("fails explicitly when every reward pool is exhausted without consuming RNG", () => {
    const unavailable = { card: false, basic: false, boon: false, astral: false, trinket: false, unique: false };
    const weights = resolveLootWeights({ source: "boss", progress, available: unavailable });
    const rng = () => {
      throw new Error("Exhausted pools must not draw");
    };
    expect(() => rollLootGroup(weights, rng)).toThrow("Cannot select from an empty loot pool");
    expect(() => rollLootGearRarity(weights, rng, unavailable)).toThrow("Cannot select from an empty loot pool");
  });
});
