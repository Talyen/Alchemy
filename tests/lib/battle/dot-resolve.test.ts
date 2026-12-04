import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { applyEnemyDotDamage, detonateEnemyStatuses } from "@/lib/battle/dot-resolve";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { BATTLE_CONFIG } from "@/lib/game-constants";
import { regressionBattle, makeCombatTexts as makeTexts, patchBattleState } from "../../fixtures/battle";
import { damageText, healText } from "../../fixtures/combat-text";
import { expectCombatText, expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth, manaPool } from "../../fixtures/battle-resources";

describe("applyEnemyDotDamage", () => {
  it("pays burn-defeat gear before stack decay so a lethal last stack still counts", () => {
    const state = patchBattleState({
      enemyHealth: 1,
      playerHealth: 20,
      enemyStatuses: { burn: 1 },
      gearEffects: { healOnBurnEnemyDefeated: 6 },
    });
    const next = applyEnemyDotDamage(state, [{ status: "burn", finalDamage: 1, nextStacks: 0 }], makeTexts());
    expectBattleState(next, { enemyHealth: 0, enemyStatuses: { burn: 0 }, playerHealth: 26 });
  });

  it("sums pulses into one hit, decays Armor once, and commits all remaining stacks", () => {
    const state = patchBattleState({
      enemyHealth: 30,
      enemyMitigation: { armor: 3 },
      enemyStatuses: { burn: 4, poison: 2 },
    });
    const next = applyEnemyDotDamage(
      state,
      [
        { status: "burn", finalDamage: 4, nextStacks: 2 },
        { status: "poison", finalDamage: 2, nextStacks: 1 },
      ],
      makeTexts(),
    );
    expect(next.enemyHealth).toBe(24);
    expect(next.enemyMitigation.armor).toBe(3 - BATTLE_CONFIG.ARMOR_DECAY_AMOUNT);
    expect(next.enemyStatuses).toMatchObject({ burn: 2, poison: 1 });
    expect(state.enemyStatuses).toMatchObject({ burn: 4, poison: 2 });
  });

  it.each([4, 6, 7, 8, 9])("attributes ordered pulse rewards only to Health actually lost from %i Health", (health) => {
    const state = patchBattleState({
      enemyHealth: health,
      ...manaPool(0, 3),
      gearEffects: { elementalDamageManaChance: 100 },
      trinketEffects: { cutpurseGoldChance: 100 },
    });
    const next = applyEnemyDotDamage(
      state,
      [
        { status: "poison", finalDamage: 4, nextStacks: 0 },
        { status: "burn", finalDamage: 2, nextStacks: 0 },
        { status: "bleed", finalDamage: 3, nextStacks: 0 },
      ],
      makeTexts(),
    );
    expect(next.enemyHealth).toBe(0);
    expect(next.mana).toBe(health > 4 ? 1 : 0);
    expect(next.gold).toBe(state.gold + Math.max(0, health - 6));
  });
});

describe("detonateEnemyStatuses", () => {
  it("limits Septic Shock to Poison in a combined detonation", () => {
    const state = patchBattleState({
      ...enemyHealth(100),
      enemyStatuses: { burn: 10, bleed: 10, poison: 10 },
      talentEffects: { bleedPoisonDamageTakenPercent: 10 },
    });
    const texts = makeTexts();
    const next = detonateEnemyStatuses(state, ["burn", "bleed", "poison"], texts);
    expect(next.enemyHealth).toBe(69);
    expectCombatText(texts, damageText("enemy", "poison", 11));
    expectCombatText(texts, damageText("enemy", "burn", 10));
    expectCombatText(texts, damageText("enemy", "bleed", 10));
  });

  it("applies the Burn bonus against a bleeding enemy to Burn detonation", () => {
    const state = patchBattleState({
      enemyHealth: 30,
      enemyStatuses: { burn: 8, bleed: 2 },
      gearEffects: { burnDamageBonusToBleedingPercent: 50 },
    });
    const texts = makeTexts();
    const next = detonateEnemyStatuses(state, ["burn"], texts);
    expectBattleState(next, { enemyHealth: 18, enemyStatuses: { burn: 0 } });
    expectCombatText(texts, damageText("enemy", "burn", 12));
  });

  it.each(["burn", "poison"] as const)("keeps queued Bleed leech when detonating only %s", (status) => {
    const state = patchBattleState({
      enemyHealth: 30,
      playerHealth: 20,
      enemyStatuses: { [status]: 8, bleed: 6 },
      pendingBleedLeechHealing: 6,
    });
    const next = detonateEnemyStatuses(state, [status], makeTexts());
    expectBattleState(next, { playerHealth: 20, pendingBleedLeechHealing: 6, enemyStatuses: { bleed: 6 } });
  });

  it("does not count Poison damage toward Bleed leech in a combined detonation", () => {
    const state = patchBattleState({
      enemyHealth: 30,
      playerHealth: 20,
      enemyStatuses: { poison: 8, bleed: 2 },
      pendingBleedLeechHealing: 6,
    });
    const next = detonateEnemyStatuses(state, ["bleed", "poison"], makeTexts());
    expectBattleState(next, { playerHealth: 21, pendingBleedLeechHealing: 0 });
  });

  it("bursts remaining bleed and poison in one health transition", () => {
    const state = patchBattleState({
      enemyHealth: 30,
      enemyStatuses: { bleed: 6, poison: 4 },
    });
    const texts = makeTexts();
    const next = detonateEnemyStatuses(state, ["bleed", "poison"], texts);
    expectBattleState(next, { enemyHealth: 20, enemyStatuses: { bleed: 0, poison: 0 } });
    expectCombatText(texts, damageText("enemy", "bleed", 6));
    expectCombatText(texts, damageText("enemy", "poison", 4));
  });

  it("pays pending bleed leech against actual health lost, then clears the pending amount", () => {
    const state = patchBattleState({
      enemyHealth: 30,
      playerHealth: 20,
      enemyStatuses: { bleed: 6 },
      pendingBleedLeechHealing: 3,
    });
    const texts = makeTexts();
    const next = detonateEnemyStatuses(state, ["bleed"], texts);
    expectBattleState(next, { enemyHealth: 24, pendingBleedLeechHealing: 0, playerHealth: 22 });
    expectCombatText(texts, healText("player", "health", 2));
  });
});

describe("remaining-tick detonation", () => {
  it.each([
    [5, 15],
    [10, 39],
  ])("sums the full decay of %i Poison", (poison, total) => {
    const state = patchBattleState({ ...enemyHealth(100), enemyStatuses: { poison, bleed: 6 } });
    const texts = makeTexts();
    const next = detonateEnemyStatuses(state, ["bleed", "poison"], texts, "remaining-ticks");
    expect(next.enemyHealth).toBe(100 - total - 6);
    expectBattleState(next, { enemyStatuses: { poison: 0, bleed: 0 } });
    expect(detonateEnemyStatuses(next, ["bleed", "poison"], texts, "remaining-ticks")).toBe(next);
    expect(state.enemyStatuses.poison).toBe(poison);
  });

  it("rounds each projected tick and excludes random Poison growth", () => {
    const state = patchBattleState({
      ...enemyHealth(100),
      enemyStatuses: { poison: 5 },
      currentEnemy: {
        traits: [{ id: "poison-resistance", title: "Poison Resistance", description: "" }],
      },
      rng: () => {
        throw new Error("Detonation must not roll future procs");
      },
    });
    const multiplier = 0.75;
    const next = detonateEnemyStatuses(state, ["poison"], makeTexts(), "remaining-ticks");
    expect(next.enemyHealth).toBe(100 - [5, 4, 3, 2, 1].reduce((sum, tick) => sum + Math.round(tick * multiplier), 0));
  });

  it("leaves a defeated enemy untouched instead of detonating its corpse", () => {
    const state = patchBattleState({
      enemyHealth: 0,
      enemyStatuses: { burn: 8 },
    });
    const texts = makeTexts();
    const next = detonateEnemyStatuses(state, ["burn"], texts);
    expect(next).toBe(state);
    expect(texts).toEqual([]);
  });

  it("resolves enemy health thresholds before kill payouts during DoT damage", () => {
    const state = patchBattleState({
      ...enemyHealth(6, 10),
      currentEnemy: { traits: [{ id: "second-wind", title: "Second Wind", description: "" }] },
      gearEffects: { healOnBurnEnemyDefeated: 6 },
      ...playerHealth(20, 30),
    });
    // 4 burn damage brings enemy from 6 to 2 (crosses half-health 5). Second Wind triggers.
    // The enemy is healed rather than dying, so healOnBurnEnemyDefeated must not fire prematurely.
    const next = applyEnemyDotDamage(state, [{ status: "burn", finalDamage: 4, nextStacks: 0 }], makeTexts());
    expect(next.flags.secondWindTriggered).toBe(true);
    expect(next.enemyHealth).toBeGreaterThan(2);
    expect(next.playerHealth).toBe(20);
  });

  it.each([
    { source: "tick", roll: 0.099, gold: 4 },
    { source: "tick", roll: 0.1, gold: 0 },
    { source: "detonation", roll: 0.099, gold: 4 },
    { source: "detonation", roll: 0.1, gold: 0 },
  ])("Cutpurse Knife pays $gold Gold for a Bleed $source at roll $roll", ({ source, roll, gold }) => {
    const state = patchBattleState({
      ...enemyHealth(100),
      enemyStatuses: { bleed: 4 },
      trinketEffects: { cutpurseGoldChance: 10 },
      rng: () => roll,
    });
    const next = source === "tick" ? tickEnemyStatuses(state, []) : detonateEnemyStatuses(state, ["bleed"], []);
    expect(next.enemyHealth).toBe(96);
    expect(next.gold).toBe(state.gold + gold);
  });

  it.each([
    { health: 20, bleed: 0, healed: 5 },
    { health: 6, bleed: 0, healed: 3 },
    { health: 6, bleed: 4, healed: 1 },
  ])(
    "Blackfletch's Poison Leech caps healing at Poison Health loss: $health Health, $bleed Bleed",
    ({ health, bleed, healed }) => {
      const card = makeDamageCard("physical", 1, { tags: ["archery"] });
      const state = regressionBattle({
        hand: [card],
        ...playerHealth(5, 30),
        enemyHealth: health,
        enemyMaxHealth: 100,
        enemyStatuses: { poison: 4, bleed },
        gearEffects: { archeryDetonateBleedPoison: 1 },
        talentEffects: { poisonLeechChance: 100 },
      });
      const next = playBattleCardResolved(state, card.id, 0).state;
      expect(next.enemyStatuses.poison).toBe(0);
      expect(next.playerHealth).toBe(5 + healed);
    },
  );

  it("Blackfletch's Poison detonation can trigger Hemotoxin", () => {
    const card = makeDamageCard("physical", 1, { tags: ["archery"] });
    const state = regressionBattle({
      hand: [card],
      ...enemyHealth(29, 100),
      enemyStatuses: { poison: 4 },
      gearEffects: { archeryDetonateBleedPoison: 1 },
      talentEffects: { poisonBleedDamageChance: 100 },
    });
    const next = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(next, { enemyHealth: 8, enemyStatuses: { bleed: 10 } });
  });

  it("a lethal Poison detonation does not fund later Bleed rewards", () => {
    const draw = makeEffectCard(cardEffect.gainGold(1));
    const state = regressionBattle({
      deck: [draw],
      ...playerHealth(5, 30),
      ...enemyHealth(4, 30),
      enemyStatuses: { poison: 4, bleed: 4 },
      pendingBleedLeechHealing: 4,
      talentEffects: { drawOnBleedDamageChance: 100 },
      trinketEffects: { cutpurseGoldChance: 100 },
    });
    const next = detonateEnemyStatuses(state, ["poison", "bleed"], []);
    expectBattleState(next, { enemyHealth: 0, playerHealth: 5, pendingBleedLeechHealing: 0 });
    expect(next.hand).toHaveLength(0);
    expect(next.gold).toBe(state.gold);
  });
});
