import { describe, expect, it, vi } from "vitest";
import { computeCardDamageToEnemy } from "@/lib/battle/damage-calc";
import { computeBaseDamage } from "@/lib/battle/player-damage-base";
import { getEnemyDamageMultiplier } from "@/lib/battle/status-helpers";
import { detonateEnemyStatuses } from "@/lib/battle/dot-resolve";
import { CRIT_MULTIPLIER } from "@/lib/game-constants";
import type { BattleCardEffect } from "@/lib/game-data";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import {
  withBattleState,
  regressionBattle,
  dealDamage,
  makeCombatTexts,
  makeEffect,
  makeTestCard,
  patchBattleState,
  type BattleStatePatch,
} from "../../fixtures/battle";
import { damageText } from "../../fixtures/combat-text";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";

describe("computeCardDamageToEnemy", () => {
  const physicalEffect: Extract<BattleCardEffect, { kind: "damage" }> = cardEffect.damage("physical", 6);

  it.each(["rolled", "next-hit", "physical", "guaranteed"] as const)(
    "%s critical hits share the bonus formula and preserve RNG consumption",
    (source) => {
      const rng = vi.fn(() => 0);
      const state = patchBattleState({
        enemyMitigation: { block: 0, armor: 0 },
        talentEffects: {},
        flags: { nextHitCrit: source === "next-hit", nextPhysicalCrit: source === "physical" },
        rng,
      });
      const context = { manaAtStart: 3, guaranteedCrit: source === "guaranteed" };
      const result = computeCardDamageToEnemy(state, physicalEffect, undefined, context);
      expect(result.modifiedDamage).toBe(physicalEffect.amount * CRIT_MULTIPLIER);
      expect(result.critical).toBe(true);
      expect(result.nextState.flags.nextHitCrit).toBe(false);
      expect(result.nextState.flags.nextPhysicalCrit).toBe(false);
      expect(rng).toHaveBeenCalledTimes(source === "rolled" ? 1 : 0);

      rng.mockClear();
      const zeroDamage = computeCardDamageToEnemy(state, { ...physicalEffect, amount: 0 }, undefined, context);
      expect(zeroDamage.modifiedDamage).toBe(0);
      expect(zeroDamage.critical).toBe(false);
      expect(zeroDamage.nextState.flags.nextHitCrit).toBe(source === "next-hit");
      expect(zeroDamage.nextState.flags.nextPhysicalCrit).toBe(source === "physical");
      expect(rng).toHaveBeenCalledTimes(source === "rolled" ? 1 : 0);
    },
  );

  it("stacks resource and flat bonuses once before Block and Armor, preserving input state", () => {
    const state = regressionBattle({
      playerStatuses: { forge: 3, armor: 5, block: 10 },
      enemyMitigation: { block: 4, armor: 3 },
      enemyStatuses: { poison: 1, bleed: 1 },
      talentEffects: {
        forgeToPhysicalDamageMultiplier: 2,
        armorPhysicalDamagePercent: 50,
        blockToPhysicalDamageMultiplier: 0.5,
        flatPhysicalDamage: 2,
      },
      gearEffects: { flatPhysicalDamage: 3 },
    });
    const texts = makeCombatTexts();
    const result = dealDamage(state, makeEffectCard(physicalEffect), texts);
    expect(result.enemyHealth).toBe(12);
    expect(result.enemyMitigation).toEqual({ block: 0, armor: 2, forge: 0 });
    expect(texts).toContainEqual(damageText("enemy", "physical", 18));
    expect(state.enemyHealth).toBe(30);
    expect(state.playerStatuses).toMatchObject({ forge: 3, armor: 5, block: 10 });
  });

  it("applies consumeDamageBonusPercent to non-burn consume damage", () => {
    const holyEffect: Extract<BattleCardEffect, { kind: "damage" }> = cardEffect.damage("holy", 10);
    const state = regressionBattle({
      enemyMitigation: { block: 0, armor: 0 },
      talentEffects: { consumeDamageBonusPercent: 20 },
    });
    const { modifiedDamage } = computeCardDamageToEnemy(
      state,
      holyEffect,
      makeTestCard({ id: "avatar", title: "Avatar", descriptionLines: [], consume: true, effects: [holyEffect] }),
    );
    expect(modifiedDamage).toBe(12);
  });
});

it.each([14, 15, 16])("low-health damage bonuses requires strictly below half Health at %s/30", (playerHealth) => {
  const base = patchBattleState();
  const state = regressionBattle({
    playerHealth,
    playerMaxHealth: 30,
    talentEffects: { ...base.talentEffects, physicalDamageBelowHalfHealthPercent: 100, bleedDesperateMultiplier: 1.5 },
  });
  expect(computeCardDamageToEnemy(state, cardEffect.damage("physical", 10)).modifiedDamage).toBe(
    playerHealth < 15 ? 20 : 10,
  );
  expect(computeCardDamageToEnemy(state, cardEffect.damage("bleed", 10)).modifiedDamage).toBe(
    playerHealth < 15 ? 15 : 10,
  );
});

describe("resolved card damage", () => {
  it("resolves Block before Armor, decays Armor, and reports only damage reaching Health without mutating input", () => {
    const state = regressionBattle({ enemyMitigation: { block: 4, armor: 3 } });
    const card = makeDamageCard("physical", 10);
    const texts = makeCombatTexts();
    const result = dealDamage(state, card, texts);
    expect(result.enemyHealth).toBe(27);
    expect(result.enemyMitigation).toEqual({ block: 0, armor: 2, forge: 0 });
    expect(texts).toContainEqual(damageText("enemy", "physical", 3));
    expect(state.enemyHealth).toBe(30);
    expect(state.enemyMitigation).toEqual({ block: 4, armor: 3, forge: 0 });
  });

  it("combines Gear and Talent damage once before mitigation", () => {
    const state = regressionBattle({
      gearEffects: { flatPhysicalDamage: 3 },
      talentEffects: { flatPhysicalDamage: 2 },
    });
    expect(dealDamage(state, makeDamageCard("physical", 5)).enemyHealth).toBe(20);
  });

  it.each(["block", "armor"] as const)("uses live %s plus Forge and preserves Forge", (resource) => {
    const state = regressionBattle({ playerStatuses: { [resource]: 7, forge: 3 } });
    const effect = makeEffect("physical", 0, resource === "block" ? { equalToBlock: true } : { equalToArmor: true });
    const result = dealDamage(state, makeEffectCard(effect));
    expectBattleState(result, { enemyHealth: 20, playerStatuses: { forge: 3 } });
    expect(result.playerStatuses[resource]).toBe(7);
  });

  it("caps lethal hits at zero and leaves Forge untouched for zero damage", () => {
    expect(dealDamage(patchBattleState({ enemyHealth: 3 }), makeDamageCard("physical", 100)).enemyHealth).toBe(0);
    const state = regressionBattle();
    const texts = makeCombatTexts();
    const result = dealDamage(state, makeDamageCard("physical", 0), texts);
    expectBattleState(result, { enemyHealth: 30, playerStatuses: { forge: 0 } });
    expect(texts).toEqual([]);
  });

  it("spends the first-Burn Boon opportunity once", () => {
    const card = makeDamageCard("burn", 5);
    const state = regressionBattle({ trinketEffects: { firstBurnDoubled: true } });
    const first = dealDamage(state, card);
    expectBattleState(first, { enemyHealth: 20, flags: { firstBurnTrinketDoubledUsed: true } });
    const second = dealDamage(first, card);
    expect(second.enemyHealth).toBe(15);
    const ordinary = dealDamage(regressionBattle(), card);
    expect(ordinary.enemyHealth).toBe(25);
  });

  it("does not spend Meteorite on a Bleed hit shared by Bloodember Pendant", () => {
    const card = makeDamageCard("bleed", 5);
    const state = regressionBattle({
      trinketEffects: { firstBurnDoubled: true },
      gearEffects: { sharedBurnBleedBonuses: 1 },
    });
    const result = dealDamage(state, card);
    expectBattleState(result, { enemyHealth: 25, flags: { firstBurnTrinketDoubledUsed: false } });
  });

  it.each(["burn", "poison", "bleed", "freeze", "stun"] as const)(
    "reports exact %s damage and builds only its matching status",
    (damageType) => {
      const state = regressionBattle();
      const texts = makeCombatTexts();
      const result = dealDamage(state, makeEffectCard(makeEffect(damageType, 5)), texts);
      expect(result.enemyHealth).toBe(25);
      expect(result.enemyStatuses).toEqual({ ...state.enemyStatuses, [damageType]: 5 });
      expect(texts).toContainEqual(damageText("enemy", damageType, 5));
    },
  );

  it("pays queued Bleed Leech once when its stacks detonate", () => {
    const state = regressionBattle({ playerHealth: 20 });
    const afterHit = dealDamage(state, makeEffectCard(makeEffect("bleed", 5, { lifesteal: true })));
    expectBattleState(afterHit, { pendingBleedLeechHealing: 5, playerHealth: 23 });
    const afterDetonate = detonateEnemyStatuses(afterHit, ["bleed"], []);
    expectBattleState(afterDetonate, { pendingBleedLeechHealing: 0, playerHealth: 26 });
    expect(detonateEnemyStatuses(afterDetonate, ["bleed"], []).playerHealth).toBe(26);
  });

  it("removes Armor with Archery and Sundering, and lets Burn bypass Armor", () => {
    const state = regressionBattle({ enemyMitigation: { armor: 5 } });
    const card = makeDamageCard("physical", 10, { tags: ["archery"] });
    const pierced = dealDamage(
      withBattleState(state, { talentEffects: { archeryArmorRemoval: 1, archeryDamageBonus: 1 } }),
      card,
    );
    expectBattleState(pierced, { enemyHealth: 23, enemyMitigation: { armor: 3 } });
    const sundered = dealDamage(withBattleState(state, { trinketEffects: { sunderingArmorPiercing: 2 } }), card);
    expectBattleState(sundered, { enemyHealth: 23, enemyMitigation: { armor: 2 } });
    expect(dealDamage(state, makeDamageCard("burn", 10)).enemyHealth).toBe(20);
  });

  it.each<[string, BattleStatePatch]>([
    ["Brittle Ice", { enemyCC: { freezeSkipTurns: 1 }, talentEffects: { freezeDamageBonusVsFrozen: 1 } }],
    ["Corrosive", { enemyStatuses: { poison: 5 }, talentEffects: { poisonDamageBonusVsPoisoned: 1 } }],
  ])("%s cannot turn zero damage into a hit", (_name, patch) => {
    const state = patchBattleState(patch);
    expect(computeBaseDamage(state, { kind: "damage", damageType: "nature", amount: 0 })).toBe(0);
    expect(computeBaseDamage(state, { kind: "damage", damageType: "nature", amount: 1 })).toBe(2);
    const bleeding = patchBattleState({
      ...patch,
      enemyStatuses: { ...patch.enemyStatuses, bleed: 1 },
      talentEffects: { ...patch.talentEffects, bleedPoisonDamageTakenPercent: 50 },
    });
    expect(computeBaseDamage(bleeding, { kind: "damage", damageType: "poison", amount: 1 })).toBe(3);
  });

  it.each(["stun", "freeze"] as const)("keeps %s vulnerability talents against resistant enemies", (status) => {
    const state = patchBattleState({
      currentEnemy: { traits: [{ id: "burn-resistance", title: "Resistant", description: "" }] },
      enemyCC: { stunSkipTurns: status === "stun" ? 1 : 0, freezeSkipTurns: status === "freeze" ? 1 : 0 },
      talentEffects: { stunDoubleDamage: true, freezeDamageBonusVsFrozen: 1 },
    });
    expect(getEnemyDamageMultiplier(state, "burn")).toBe(status === "stun" ? 1 : 0.5);
    const result = dealDamage(state, makeDamageCard("burn", 6));
    expect(result.enemyHealth).toBe(state.enemyHealth - (status === "stun" ? 6 : 4));
  });

  it.each([{ equalToBlock: true }, { equalToArmor: true }])("adds Opening to resource-based attacks: %j", (scaling) => {
    const state = regressionBattle({
      playerStatuses: { block: 6, armor: 6 },
      gold: 12,
      flags: { nextHitPhysicalBonus: 4 },
    });
    const result = dealDamage(state, makeEffectCard({ kind: "damage", damageType: "physical", amount: 0, ...scaling }));
    expect(result.enemyHealth).toBe(state.enemyHealth - 10);
    expect(result.flags.nextHitPhysicalBonus).toBe(0);
  });
});
