import { describe, expect, it } from "vitest";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { projectEnemyDotDamage } from "@/lib/battle/dot-resolve";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { addGoldWithCombatText } from "@/lib/battle/player-rewards";
import { tickEnemyPoison, tickEnemyStatuses, tickPlayerStatuses } from "@/lib/battle/status-ticks";
import { applyWishEffect } from "@/lib/battle/wish";
import { cardById, companionLibrary, enemyById, type BattleCard, type DamageType } from "@/lib/game-data";
import { gearDefinitions, getGearLootAvailability, uniqueItemList } from "@/lib/gear";
import { makeEffect, makeTestCard, regressionBattle, type BattleStatePatch } from "../../fixtures/battle";

function battle(patch: BattleStatePatch = {}) {
  return regressionBattle({
    enemyHealth: 100,
    enemyMaxHealth: 100,
    playerHealth: 30,
    playerMaxHealth: 30,
    currentEnemy: { ...enemyById.goblin, traits: [] },
    ...patch,
  });
}

function attack(damageType: DamageType, amount: number, patch: Partial<BattleCard> = {}) {
  return makeTestCard({ cost: 0, effects: [makeEffect(damageType, amount)], ...patch });
}

function play(state: ReturnType<typeof battle>, card: BattleCard) {
  return playBattleCardResolved({ ...state, hand: [card] }, card.id, 0).state;
}

describe("Uniques for the twelve new bases", () => {
  it("registers a named Unique and its Astral portrait on each base", () => {
    const bases = [
      "dueling-rapier",
      "harvest-scythe",
      "thornbow",
      "star-astrolabe",
      "venom-flask",
      "thornwood-shield",
      "chainmail",
      "runeweave-robe",
      "pilgrims-mantle",
      "ashen-coat",
      "coin-brooch",
      "falconers-whistle",
    ];
    for (const base of bases) {
      const items = uniqueItemList.filter((item) => item.baseItemId === base);
      expect(items).toHaveLength(1);
      const [unique] = items;
      const astral = gearDefinitions[`${base}-astral`]!;
      expect(gearDefinitions[unique!.id]).toMatchObject({
        rarity: "unique",
        art: astral.art,
        salvageValue: astral.salvageValue,
      });
      expect(getGearLootAvailability(undefined, [base])).toEqual({ basic: true, astral: true, unique: true });
    }
  });

  it("The Second Salute applies Bleed on enemy Dodge without landing the original hit", () => {
    const state = battle({ rng: () => 0.01, gearEffects: { bleedOnEnemyDodge: 3 } });
    const card = attack("bleed", 10);
    const result = playBattleCardResolved({ ...state, hand: [card] }, card.id, 0);
    expect(result.state).toMatchObject({ enemyHealth: 100, enemyStatuses: { bleed: 3 } });
    expect(result.combatTexts).toContainEqual({
      target: "enemy",
      kind: "status",
      stat: "bleed",
      amount: 3,
      feedback: "secondary",
    });
    expect(result.combatTexts).not.toContainEqual(expect.objectContaining({ kind: "damage", stat: "bleed" }));
    expect(play(state, attack("physical", 10)).enemyStatuses.bleed).toBe(0);
  });

  it("The Reaper’s Due uses actual Bleed Health loss and pays only the stronger Leech", () => {
    const state = battle({
      enemyHealth: 8,
      enemyStatuses: { bleed: 20 },
      playerHealth: 10,
      gearEffects: { bleedTickLeechPercent: 25 },
    });
    expect(tickEnemyStatuses(state, []).playerHealth).toBe(12);
    const queued = { ...state, pendingBleedLeechHealing: 20 };
    expect(tickEnemyStatuses(queued, []).playerHealth).toBe(14);
  });

  it("Bramblewake credits damage fully absorbed by Block, including Breachcall, but skips bypassed Block", () => {
    const archery = attack("physical", 8, { tags: ["archery"] });
    const state = battle({
      activeCompanion: companionLibrary.wolf,
      enemyMitigation: { block: 16 },
      gearEffects: { thornsFromBlockedArchery: 1, companionArcheryBlockDamageMultiplier: 2 },
    });
    expect(play(state, archery)).toMatchObject({
      enemyHealth: 100,
      enemyMitigation: { block: 0 },
      playerStatuses: { thorns: 4 },
    });
    const bypass = attack("physical", 8, {
      tags: ["archery"],
      effects: [makeEffect("physical", 8, { ignoreBlock: true })],
    });
    expect(play(state, bypass).playerStatuses.thorns).toBe(0);
  });

  it("The Fixed Star upgrades the actual top card before Wish draws it", () => {
    const top = { ...cardById.slash!, uid: 71 };
    const other = { ...cardById.block!, uid: 72 };
    const state = battle({ deck: [other, top], gearEffects: { wishUpgradesTopCard: 1, drawOnWish: 1 } });
    const result = applyWishEffect(state, undefined, 1, []);
    expect(result.wishOptions?.length).toBeGreaterThan(0);
    expect(result.hand.find((card) => card.id === top.id)?.effects[0]).toMatchObject({
      amount: (top.effects[0] as ReturnType<typeof makeEffect>).amount + 1,
    });
    expect(result.deck).toEqual([other]);
    expect(state.deck).toEqual([other, top]);
    const twice = applyWishEffect(state, undefined, 2, []);
    expect(twice.hand.map((card) => card.effects[0])).toEqual(
      [top, other].map((card) => ({
        ...card.effects[0],
        amount: (card.effects[0] as ReturnType<typeof makeEffect>).amount + 1,
      })),
    );
  });

  it("The Second Dose shares decay between normal ticks, Rotbloom and remaining-tick projections", () => {
    const state = battle({
      exhausted: [makeTestCard({ consume: true }), makeTestCard()],
      enemyStatuses: { poison: 15 },
      gearEffects: { poisonDecayReductionPerConsumed: 1 },
    });
    expect(tickEnemyPoison(state, [], true).enemyStatuses.poison).toBe(13);
    expect(tickEnemyPoison(state, []).enemyStatuses.poison).toBe(13);
    expect(projectEnemyDotDamage(state, "poison", "remaining-ticks")).toBe(94);
    const preserved = { ...state, flags: { ...state.flags, preserveEnemyPoison: true } };
    expect(tickEnemyPoison(preserved, [], true).enemyStatuses.poison).toBe(15);
  });

  it("Ironwood Gate uses pre-Dodge Armor and Thorns and leaves Thorns available for a later hit", () => {
    const state = battle({
      playerStatuses: { armor: 2, thorns: 4 },
      gearEffects: { dodgeNatureFromThornsWithArmor: 1 },
      flags: { dodgeNextAttack: true },
    });
    expect(applyEnemyAbility(state, attack("physical", 8), [])).toMatchObject({
      playerHealth: 30,
      playerStatuses: { armor: 2, thorns: 4 },
      enemyHealth: 96,
    });
  });

  it("Blacksteel Mail grants Block after Armor decay without spending Forge", () => {
    const state = battle({ playerStatuses: { armor: 2, forge: 3 }, gearEffects: { blockFromForgeOnArmorDecay: 1 } });
    const hit = attack("physical", 8);
    const baseline = applyEnemyAbility({ ...state, gearEffects: battle().gearEffects }, hit, []);
    expect(applyEnemyAbility(state, hit, [])).toMatchObject({
      playerHealth: baseline.playerHealth,
      playerStatuses: { armor: 1, forge: 3, block: 3 },
    });
    const burn = { ...state, playerStatuses: { ...state.playerStatuses, burn: 4 } };
    expect(tickPlayerStatuses(burn, []).playerStatuses.block).toBe(0);
  });

  it("Frostscript damages and builds Freeze before the enemy acts, through normal Block mitigation", () => {
    const state = battle({ mana: 4, gearEffects: { turnEndFreezeFromMana: 1 } });
    const open = endPlayerTurn(state);
    if (open.kind === "haste") throw new Error("Expected the enemy phase");
    expect(open.enemyTurnStartState).toMatchObject({ enemyHealth: 98, enemyStatuses: { freeze: 2 } });
    expect(open.combatTexts).toContainEqual(
      expect.objectContaining({ kind: "damage", target: "enemy", stat: "freeze", amount: 2 }),
    );
    const blocked = endPlayerTurn({ ...state, enemyMitigation: { ...state.enemyMitigation, block: 4 } });
    if (blocked.kind === "haste") throw new Error("Expected the enemy phase");
    expect(blocked.enemyTurnStartState).toMatchObject({ enemyHealth: 100, enemyStatuses: { freeze: 0 } });
  });

  it("The Pilgrim’s Vow requires full Health and a Holy attack that damages the enemy", () => {
    const state = battle({ playerStatuses: { poison: 4 }, gearEffects: { holyHitCleanseAtFullHealth: 1 } });
    const holy = attack("holy", 6);
    expect(play(state, holy).playerStatuses.poison).toBe(0);
    expect(play({ ...state, playerHealth: 29 }, holy).playerStatuses.poison).toBe(4);
    expect(
      play({ ...state, enemyMitigation: { ...state.enemyMitigation, block: 10 } }, holy).playerStatuses.poison,
    ).toBe(4);
  });

  it("Emberkeeper gains Block from Burn on Consume and preserves the enemy’s stacks", () => {
    const state = battle({ enemyStatuses: { burn: 7 }, gearEffects: { blockFromEnemyBurnOnConsume: 1 } });
    const card = makeTestCard({ cost: 0, effects: [makeEffect("physical", 1)], consume: true });
    const result = play(state, card);
    expect(result).toMatchObject({ playerStatuses: { block: 4 }, enemyStatuses: { burn: 7 } });
    expect(play(state, { ...card, consume: false }).playerStatuses.block).toBe(0);
  });

  it("Paid in Full restores Mana on an actual theft and respects the Mana cap", () => {
    const state = battle({ mana: 0, maxMana: 1, gearEffects: { manaOnGoldTheft: 1 } });
    expect(addGoldWithCombatText(state, 3, []).mana).toBe(0);
    expect(addGoldWithCombatText(state, 3, [], { theft: true }).mana).toBe(1);
    expect(addGoldWithCombatText({ ...state, mana: 1 }, 3, [], { theft: true }).mana).toBe(1);
  });

  it("Wingbeat adds a separate Nature hit after Companion damage and keeps the original type", () => {
    const state = battle({ activeCompanion: companionLibrary.wolf, gearEffects: { companionNatureFollowUp: 1 } });
    const texts: Parameters<typeof processCompanionTurnStart>[1] = [];
    const enhanced = processCompanionTurnStart(state, texts);
    const ordinary = processCompanionTurnStart({ ...state, gearEffects: battle().gearEffects }, []);
    const original = 100 - ordinary.enemyHealth;
    expect(original).toBeGreaterThan(0);
    expect(enhanced.enemyHealth).toBe(ordinary.enemyHealth - Math.round(original / 2));
    expect(enhanced.enemyStatuses.bleed).toBe(ordinary.enemyStatuses.bleed);
    expect(texts).toContainEqual(expect.objectContaining({ kind: "damage", target: "enemy", stat: "nature" }));
  });
});
