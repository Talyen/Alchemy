import { describe, expect, it } from "vitest";
import { applyEnemyHealingWithCombatText } from "@/lib/battle/enemy-healing";
import { processEnemyDamageEffect, applyEnemyLeechHealing } from "@/lib/battle/enemy-attack-damage";
import { processEnemyRegeneration } from "@/lib/battle/enemy-turn-traits";
import { processEncounterTraitActionStart } from "@/lib/battle/encounter-trait-events";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { companionLibrary } from "@/lib/game-data";
import { computeLeechHeal } from "@/lib/battle/stun-leech-resolution";
import { regressionBattle, patchBattleState } from "../../fixtures/battle";
import { healText } from "../../fixtures/combat-text";
import { expectBattleState } from "../../helpers/battle-assertions";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { makeDamageCard } from "../../fixtures/cards";

describe("combat perk regressions", () => {
  it("Shock Absorber prevents Stun buildup when a hit breaks through Block", () => {
    const damageType = "stun";
    const state = patchBattleState({
      playerHealth: 30,
      playerStatuses: { block: 2 },
      talentEffects: { blockPreventsStun: true },
    });
    const result = processEnemyDamageEffect(state, { kind: "damage", damageType, amount: 6 }, []);
    expectBattleState(result, { playerHealth: 26, playerStatuses: { block: 0 } });
    expect(result.playerStatuses[damageType]).toBe(0);
    expect(state.playerStatuses.block).toBe(2);
    const unprotected = processEnemyDamageEffect(
      patchBattleState({ playerStatuses: { block: 2 } }),
      { kind: "damage", damageType, amount: 6 },
      [],
    );
    expect(unprotected.playerStatuses[damageType]).toBeGreaterThan(0);
  });

  it.each(["poison", "bleed", "both"] as const)("reduces all enemy healing with %s", (status) => {
    const state = patchBattleState({
      ...enemyHealth(20, 100),
      enemyRegeneration: 8,
      roomScalingMultiplier: 8,
      enemyStatuses: { poison: status === "bleed" ? 0 : 1, bleed: status === "poison" ? 0 : 1 },
      talentEffects: { poisonHalvesHealing: true, bleedHalvesEnemyHealing: true },
      currentEnemy: { traits: [{ id: "overgrowth", title: "Overgrowth", description: "" }] },
    });
    const expected = status === "both" ? 22 : 24;
    expect(applyEnemyHealingWithCombatText(state, 8, []).enemyHealth).toBe(expected);
    expect(applyEnemyLeechHealing(state, 16, []).enemyHealth).toBe(expected);
    expect(processEnemyRegeneration(state, []).enemyHealth).toBe(expected);
    expect(processEncounterTraitActionStart(state, []).enemyHealth).toBe(expected);
  });

  it("reports only Health actually restored to an enemy", () => {
    const state = patchBattleState({ ...enemyHealth(98, 100) });
    const combatTexts: Parameters<typeof applyEnemyHealingWithCombatText>[2] = [];
    const healed = applyEnemyHealingWithCombatText(state, 8, combatTexts, { skipFightPacing: true });
    expect(healed.enemyHealth).toBe(100);
    expect(combatTexts).toMatchObject([healText("enemy", "health", 2)]);

    const fullHealthTexts: typeof combatTexts = [];
    expect(applyEnemyHealingWithCombatText(healed, 8, fullHealthTexts)).toBe(healed);
    expect(fullHealthTexts).toEqual([]);
  });

  it("Vanguard's Crest applies Overheat and Intensify to absorbed-hit Forge", () => {
    const state = patchBattleState({
      playerStatuses: { block: 5, forge: 2, burn: 1 },
      trinketEffects: { vanguardCrestForgeOnBlockAbsorb: 1 },
      talentEffects: { forgeBurningBonusChance: 100, forgeBonusChance: 100 },
    });
    const result = processEnemyDamageEffect(state, { kind: "damage", damageType: "physical", amount: 5 }, []);
    expect(result.playerHealth).toBe(state.playerHealth);
    expect(result.playerStatuses.forge).toBe(5);
    expect(result.enemyHealth).toBe(state.enemyHealth);
    expect(result.enemyStatuses.burn).toBe(0);
  });

  it("Forge from Burn damage receives Forge gain bonuses", () => {
    const card = makeDamageCard("burn", 1);
    const state = regressionBattle({
      hand: [card],
      gearEffects: { forgeOnBurnVsUnburnedChances: [100] },
      playerStatuses: { burn: 1 },
      talentEffects: { forgeBurningBonusChance: 100 },
    });
    const result = playBattleCardResolved(state, card.id, 0).state;
    expect(result.playerStatuses.forge).toBe(2);
  });

  it("Sanguine Gear increases Companion Leech", () => {
    const state = regressionBattle({
      activeCompanion: {
        ...companionLibrary.wolf,
        turnStartEffects: [{ kind: "damage", damageType: "physical", amount: 8 }],
      },
      ...playerHealth(10, 100),
      gearEffects: { leechHealBonusPercent: 50 },
      talentEffects: { companionLeechChance: 100 },
    });
    const result = processCompanionTurnStart(state, []);
    const damage = state.enemyHealth - result.enemyHealth;
    expect(damage).toBeGreaterThan(0);
    expect(result.playerHealth - state.playerHealth).toBe(Math.round(computeLeechHeal(damage) * 1.5));
  });

  it("Sanguine Gear increases Parasitic Bloom Leech", () => {
    const state = patchBattleState({
      ...playerHealth(10, 100),
      enemyStatuses: { poison: 8 },
      gearEffects: { leechHealBonusPercent: 50 },
      trinketEffects: { parasiticBloomLeechChance: 100 },
    });
    const result = tickEnemyStatuses(state, []);
    expect(result.playerHealth).toBe(16);
  });

  it("Sanguine Gear increases Bloodfire Signet Leech", () => {
    const card = makeDamageCard("burn", 8);
    const state = regressionBattle({
      hand: [card],
      ...playerHealth(10, 100),
      enemyStatuses: { burn: 1, bleed: 1 },
      gearEffects: { leechHealBonusPercent: 50, burnBleedMirrorAndLeech: 1 },
    });
    expect(playBattleCardResolved(state, card.id, 0).state.playerHealth).toBe(16);
  });
});
