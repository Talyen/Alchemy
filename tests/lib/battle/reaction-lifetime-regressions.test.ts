import { describe, expect, it } from "vitest";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { purgeOnePlayerBenefit } from "@/lib/battle/player-purge";
import { processEncounterTraitActionDamage } from "@/lib/battle/encounter-trait-events";
import { companionLibrary, cardById, enemyById } from "@/lib/game-data";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { detonateEnemyStatuses } from "@/lib/battle/dot-resolve";
import { regressionBattle } from "../../fixtures/battle";
import { playFromHand } from "../../fixtures/play-from-hand";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";

describe("reaction lifetimes", () => {
  it("a Companion attack can trigger the enemy's once-per-turn Holy Retribution", () => {
    const state = regressionBattle({
      activeCompanion: companionLibrary.skeleton,
      currentEnemy: { traits: [{ id: "holy-retribution", title: "Holy Retribution", description: "" }] },
    });
    const first = processCompanionTurnStart(state, []);
    expect(first.playerHealth).toBe(state.playerHealth - 1);
    expect(first.flags.holyRetributionUsedThisTurn).toBe(true);
    expect(processCompanionTurnStart(first, []).playerHealth).toBe(first.playerHealth);
  });

  it("The Unclosing Wound retains Leech for the remaining Bleed ticks", () => {
    const state = regressionBattle({
      ...playerHealth(5, 30),
      ...enemyHealth(100),
      enemyStatuses: { bleed: 8 },
      pendingBleedLeechHealing: 8,
      gearEffects: { bleedDecaysByHalf: 1 },
    });
    const first = tickEnemyStatuses(state, []);
    expectBattleState(first, { playerHealth: 9, pendingBleedLeechHealing: 4 });
    const second = tickEnemyStatuses(first, []);
    expectBattleState(second, { playerHealth: 11, pendingBleedLeechHealing: 2 });
  });

  it("Forged Bulwark does not gain Forge when an enemy Purge removes Block", () => {
    const state = regressionBattle({ playerStatuses: { block: 3 }, talentEffects: { blockOnForgeGain: 1 } });
    const result = purgeOnePlayerBenefit(state, []).state;
    expectBattleState(result, { playerStatuses: { block: 0, forge: 0 } });
  });

  it("Counterplate retaliates against Caustic's explicit Armor removal", () => {
    const state = regressionBattle({
      playerStatuses: { armor: 1 },
      gearEffects: { stunOnArmorLostToAttack: 2, damageReductionPerMana: 1 },
      currentEnemy: { traits: [{ id: "caustic", title: "Caustic", description: "" }] },
    });
    const result = processEncounterTraitActionDamage(state, []);
    expect(result.playerStatuses.armor).toBe(0);
    expect(result.enemyHealth).toBe(state.enemyHealth - 2);
  });

  it("The Final Spark preserves its damage repeat when Smelling Salts has no damage to repeat", () => {
    const salts = cardById["smelling-salts"]!;
    const state = regressionBattle({
      hand: [salts],
      mana: 1,
      playerStatuses: { freeze: 1 },
      gearEffects: { lastManaElementalRepeat: 1, manaOnPaidConsume: 1 },
    });
    const result = playBattleCardResolved(state, salts.id, 0).state;
    expectBattleState(result, { mana: 1, uniqueGear: { finalSparkUsed: false } });
    const fireball = cardById["fireball"]!;
    const attack = playFromHand(result, fireball).state;
    expect(attack.enemyHealth).toBe(state.enemyHealth - 4);
    expect(attack.uniqueGear.finalSparkUsed).toBe(true);
  });

  it("Deep Siphon applies to a card's deferred Bleed Leech after save and resume", () => {
    const fangs = cardById.fangs!;
    const state = regressionBattle({
      hand: [fangs],
      currentEnemy: enemyById.goblin,
      ...playerHealth(10, 100),
      ...enemyHealth(100),
      gearEffects: { flatBleedDamage: 18 },
      talentEffects: { leechHealingBonus: 1 },
    });
    const hit = playBattleCardResolved(state, fangs.id, 0).state;
    expectBattleState(hit, { enemyStatuses: { bleed: 20 }, playerHealth: 21 });
    const restored = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(hit)));
    const ticked = tickEnemyStatuses({ ...restored, rng: () => 0.99 }, []);
    expectBattleState(ticked, { playerHealth: 32, pendingCardBleedLeechHealing: 0 });
    expect(detonateEnemyStatuses({ ...restored, rng: () => 0.99 }, ["bleed"], []).playerHealth).toBe(32);
    const lingering = tickEnemyStatuses(
      { ...restored, gearEffects: { ...restored.gearEffects, bleedDecaysByHalf: 1 }, rng: () => 0.99 },
      [],
    );
    expect(lingering.pendingCardBleedLeechHealing).toBe(10);
    expect(tickEnemyStatuses(lingering, []).playerHealth).toBe(38);
    const mixed = regressionBattle({
      ...playerHealth(10, 100),
      ...enemyHealth(100),
      enemyStatuses: { bleed: 40 },
      pendingBleedLeechHealing: 40,
      pendingCardBleedLeechHealing: 20,
      talentEffects: { leechHealingBonus: 1 },
    });
    expect(tickEnemyStatuses(mixed, []).playerHealth).toBe(31);
  });
});
