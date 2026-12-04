import { describe, expect, it } from "vitest";
import { processEnemyDamageEffect } from "@/lib/battle/enemy-attack-damage";
import { tickPlayerStatuses } from "@/lib/battle/status-ticks";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { cardById } from "@/lib/game-data/cards/library/cards";
import { regressionBattle, patchBattleState } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, manaPool } from "../../fixtures/battle-resources";

describe("defense and resource regressions", () => {
  it.each(["poison", "bleed"] as const)("applies matching resistance to %s ticks", (status) => {
    const state = patchBattleState({
      playerHealth: 30,
      playerStatuses: { [status]: 10 },
      gearEffects: { resistPoison: 50, resistBleed: 50 },
    });
    const result = tickPlayerStatuses(state, []);
    expect(result.playerHealth).toBe(25);
    expect(state.playerHealth).toBe(30);
  });

  it("applies Poison damage reduction to Poison ticks", () => {
    const state = patchBattleState({
      playerHealth: 30,
      playerStatuses: { poison: 5 },
      talentEffects: { poisonDamageReduction: 2 },
    });
    expect(tickPlayerStatuses(state, []).playerHealth).toBe(27);
  });

  it.each(["burn", "poison", "bleed", "stun", "freeze"] as const)(
    "uses mitigated damage for enemy %s buildup and Leech",
    (damageType) => {
      const state = patchBattleState({
        playerHealth: 30,
        ...enemyHealth(10, 30),
        gearEffects: { resistBurn: 67, resistPoison: 67, resistBleed: 67, resistStun: 67, resistFreeze: 67 },
      });
      const result = processEnemyDamageEffect(state, { kind: "damage", damageType, amount: 6, lifesteal: true }, []);
      expect(result.playerHealth).toBe(28);
      expect(result.playerStatuses[damageType]).toBe(2);
      expect(result.enemyHealth).toBe(11);
    },
  );

  it("does not lose Armor or gain buildup from fully resisted damage", () => {
    const state = patchBattleState({
      playerHealth: 30,
      playerStatuses: { armor: 2 },
      gearEffects: { resistBurn: 100 },
    });
    const result = processEnemyDamageEffect(state, { kind: "damage", damageType: "burn", amount: 6 }, []);
    expectBattleState(result, { playerHealth: 30, playerStatuses: { armor: 2, burn: 0 } });
  });

  it("Reinforce spends five Block to absorb six Physical damage", () => {
    const state = patchBattleState({
      playerHealth: 30,
      playerStatuses: { block: 10 },
      talentEffects: { blockAbsorbPhysicalBonus: 20 },
    });
    const result = processEnemyDamageEffect(state, { kind: "damage", damageType: "physical", amount: 6 }, []);
    expectBattleState(result, { playerHealth: 30, playerStatuses: { block: 5 } });
    const second = processEnemyDamageEffect(result, { kind: "damage", damageType: "physical", amount: 6 }, []);
    expectBattleState(second, { playerHealth: 30, playerStatuses: { block: 0 } });
  });

  it("Reinforce still loses extra Block against Ogre attacks", () => {
    const state = patchBattleState({
      playerStatuses: { block: 15 },
      talentEffects: { blockAbsorbPhysicalBonus: 20 },
    });
    const result = processEnemyDamageEffect(state, { kind: "damage", damageType: "physical", amount: 6 }, [], {
      physicalBlockBreakMultiplier: 2,
    });
    expect(result.playerStatuses.block).toBe(5);
  });

  it("fully resisted status ticks preserve Armor", () => {
    const state = patchBattleState({
      playerStatuses: { armor: 2, burn: 6, poison: 6, bleed: 6 },
      gearEffects: { resistBurn: 100, resistPoison: 100, resistBleed: 100 },
    });
    const result = tickPlayerStatuses(state, []);
    expect(result.playerHealth).toBe(state.playerHealth);
    expect(result.playerStatuses.armor).toBe(2);
  });

  it("Meteor spends temporary overflow Mana without reducing Mana Crystals", () => {
    const card = cardById.meteor!;
    const state = regressionBattle({ hand: [card], ...manaPool(4, 1) });
    const result = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(result, { maxMana: 1, mana: 2 });
  });
});
