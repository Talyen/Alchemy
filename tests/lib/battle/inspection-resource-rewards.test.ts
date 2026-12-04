import { describe, expect, it, vi } from "vitest";
import { cardById, companionLibrary, type BattleCard, type BattleCardEffect, type KeywordId } from "@/lib/game-data";
import { createMixedPotion } from "@/lib/alchemist";
import { getTransmutationVariants } from "@/lib/alchemist/transmutation";
import { inspectBattleCardOutcomes } from "@/lib/battle/card-damage-inspection";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { inspectedDamage } from "../../fixtures/inspection";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { makeTestCard, patchBattleState, type BattleStatePatch } from "../../fixtures/battle";
import { playerHealth, enemyHealth, manaPool } from "../../fixtures/battle-resources";
import { makeEffectCard } from "../../fixtures/cards";

function acid(keyword: KeywordId): BattleCard {
  const card = cardById["acid-potion"]!;
  return getTransmutationVariants(card, keyword, [card])[0]!.result;
}

function compare(card: BattleCard, patch: BattleStatePatch, expected: Array<number | [number, number]>) {
  const rng = vi.fn(() => 0.99);
  const state = patchBattleState({
    hand: [card],
    rng,
    ...manaPool(3, 10),
    gold: 0,
    ...playerHealth(19, 40),
    ...enemyHealth(100),
    ...patch,
  });
  const before = JSON.stringify({ card, state });
  const outcomes = inspectBattleCardOutcomes(card, state);
  expect(rng).not.toHaveBeenCalled();
  expect(JSON.stringify({ card, state })).toBe(before);
  const result = playBattleCardResolved(state, card.id, 0);
  // These recipes have distinct damage types; reactions may add later damage of the same type.
  const actual = card.effects.flatMap((effect) =>
    effect.kind === "damage"
      ? [
          result.combatTexts.find(
            (text) => text.target === "enemy" && text.kind === "damage" && text.stat === effect.damageType,
          ),
        ]
      : [],
  );
  expect(actual.map((text) => (text && "amount" in text ? text.amount : null))).toEqual(
    expected.map((amount) => (typeof amount === "number" ? amount : amount[0])),
  );
  expect(
    card.effects.flatMap((effect, index) =>
      effect.kind === "damage" ? [inspectedDamage(outcomes.get(String(index)))] : [],
    ),
  ).toEqual(expected);
}

describe("inspection follows resource rewards between ingredients", () => {
  it("includes guaranteed Leech Block before a Physical ingredient", () => {
    compare(
      createMixedPotion(acid("leech"), acid("physical")),
      {
        gearEffects: { leechBlockChance: 100 },
        talentEffects: { blockToPhysicalDamageMultiplier: 1 },
      },
      [2, 3],
    );
  });

  it("includes guaranteed Mana Siphon before a Burn ingredient", () => {
    compare(
      createMixedPotion(acid("leech"), acid("burn")),
      {
        gearEffects: { manaOnLeechChance: 100 },
        talentEffects: { burnDamagePerMana: 100 },
      },
      [2, 5],
    );
  });

  it("includes guaranteed Nature Mana refunds before a Burn ingredient", () => {
    compare(
      createMixedPotion(acid("nature"), acid("burn")),
      {
        gearEffects: { manaOnNatureDamageChance: 100 },
        talentEffects: { burnDamagePerMana: 100 },
      },
      [2, 5],
    );
  });

  it("keeps fractional Leech outcomes as a range without drawing RNG", () => {
    compare(
      createMixedPotion(acid("leech"), acid("burn")),
      {
        gearEffects: { manaOnLeechChance: 50, leechBlockChance: 50 },
        talentEffects: { burnDamagePerMana: 100 },
      },
      [2, [4, 5]],
    );
  });

  it("includes Bloodfire's guaranteed Leech against a Burning and Bleeding enemy", () => {
    compare(
      createMixedPotion(acid("burn"), acid("physical")),
      {
        enemyStatuses: { burn: 1, bleed: 1 },
        gearEffects: { burnBleedMirrorAndLeech: 1 },
        talentEffects: { physicalDamageBelowHalfHealthPercent: 100 },
      },
      [2, 2],
    );
  });

  it("includes Cutpurse's Gold before a Holy ingredient scales from the purse", () => {
    compare(
      createMixedPotion(acid("bleed"), acid("holy")),
      {
        trinketEffects: { cutpurseGoldChance: 100 },
        talentEffects: { holyGoldPercent: 100 },
      },
      [2, 4],
    );
  });

  it("keeps Cutpurse's uncertain Gold correlated with the next Holy ingredient", () => {
    compare(
      createMixedPotion(acid("bleed"), acid("holy")),
      { trinketEffects: { cutpurseGoldChance: 10 }, talentEffects: { holyGoldPercent: 100 } },
      [2, [2, 4]],
    );
  });
});

describe("inspection follows guaranteed hit rewards", () => {
  it.each<{
    name: string;
    effects: BattleCardEffect[];
    patch: BattleStatePatch;
    expected: number[];
  }>([
    {
      name: "Thornskin Armor before an Armor-scaled attack",
      effects: [cardEffect.damage("nature", 4), cardEffect.damage("physical", 0, { equalToArmor: true })],
      patch: { talentEffects: { armorOnNatureDamageChance: 100 } },
      expected: [4, 4],
    },
    {
      name: "Photosynthesis before a low-Health Physical attack",
      effects: [cardEffect.damage("nature", 4), cardEffect.damage("physical", 3)],
      patch: { talentEffects: { healOnNatureDamageChance: 100, physicalDamageBelowHalfHealthPercent: 100 } },
      expected: [4, 3],
    },
    {
      name: "Verdant Cycle before a low-Health Physical attack",
      effects: [cardEffect.damage("nature", 4), cardEffect.damage("physical", 3)],
      patch: { talentEffects: { natureLeechChance: 100, physicalDamageBelowHalfHealthPercent: 100 } },
      expected: [4, 3],
    },
    {
      name: "Virulent Leech before a low-Health Physical attack",
      effects: [cardEffect.damage("poison", 4), cardEffect.damage("physical", 3)],
      patch: { talentEffects: { poisonLeechChance: 100, physicalDamageBelowHalfHealthPercent: 100 } },
      expected: [4, 3],
    },
    {
      name: "Faith Barrier before Block-scaled Physical damage",
      effects: [cardEffect.damage("holy", 4), cardEffect.damage("physical", 0, { equalToBlock: true })],
      patch: { talentEffects: { holyBlockChance: 100 } },
      expected: [4, 4],
    },
    {
      name: "Tithe healing before a low-Health Physical attack",
      effects: [cardEffect.damage("holy", 4), cardEffect.damage("physical", 3)],
      patch: {
        talentEffects: { holyGoldChance: 100, physicalDamageBelowHalfHealthPercent: 100 },
        gearEffects: { healOnCombatGoldGain: 2 },
      },
      expected: [4, 3],
    },
    {
      name: "Flay before Kingbreaker damage",
      effects: [cardEffect.damage("bleed", 2), cardEffect.damage("stun", 2)],
      patch: {
        enemyMitigation: { armor: 7 },
        talentEffects: { bleedHalveArmorChance: 100 },
        gearEffects: { armorIncreasesStun: 1 },
      },
      expected: [2, 5],
    },
  ])("$name", ({ effects, patch, expected }) => compare(makeTestCard({ effects }), patch, expected));

  it("retains resources shared by both chance branches before the next attack", () => {
    const grant: BattleCardEffect = { kind: "player-status", status: "block", amount: 4 };
    compare(
      makeEffectCard(
        { kind: "chance", probability: 0.5, successEffects: [grant], failureEffects: [{ ...grant }] },
        cardEffect.damage("physical", 0, { equalToBlock: true }),
      ),
      {},
      [4],
    );
  });

  it("retains shared Block when chance branches grant different Thorns", () => {
    const block: BattleCardEffect = { kind: "player-status", status: "block", amount: 4 };
    compare(
      makeEffectCard(
        {
          kind: "chance",
          probability: 0.5,
          successEffects: [block, cardEffect.playerStatus("thorns", 1)],
          failureEffects: [block, cardEffect.playerStatus("thorns", 2)],
        },
        cardEffect.damage("physical", 0, { equalToBlock: true }),
      ),
      {},
      [4],
    );
  });

  it("retains Mana Crystals granted by both chance branches before Burn scaling", () => {
    const crystal: BattleCardEffect = { kind: "gain-max-mana", amount: 1 };
    compare(
      makeEffectCard(
        { kind: "chance", probability: 0.5, successEffects: [crystal], failureEffects: [{ ...crystal }] },
        cardEffect.damage("burn", 4),
      ),
      { gearEffects: { burnDamagePerManaPercent: 100 } },
      [48],
    );
  });
});

it("Rimeheart does not pace its already-paced Block a second time", () => {
  compare(
    makeEffectCard(cardEffect.damage("freeze", 4), cardEffect.damage("physical", 0, { equalToBlock: true })),
    { appliesFightPacing: true, turn: 13, playerHealth: 40, gearEffects: { freezeGrantsBlockAndMana: 1 } },
    [15, 54],
  );
});

it("Lizard Scout's Caustic damage strips Armor before Kingbreaker damage", () => {
  compare(
    makeEffectCard({ kind: "companion-action", amount: 1 }, cardEffect.damage("stun", 2)),
    {
      activeCompanion: companionLibrary["lizard-scout"],
      enemyMitigation: { armor: 7 },
      talentEffects: { poisonStripArmorByDamage: true },
      gearEffects: { armorIncreasesStun: 1 },
    },
    [7],
  );
});
