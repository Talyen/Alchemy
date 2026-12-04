import { expect, it } from "vitest";
import { cardById } from "@/lib/game-data";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { regressionBattle, type BattleStatePatch } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";

function strike(id: string, patch: BattleStatePatch) {
  const card = cardById[id]!;
  const state = regressionBattle({
    ...playerHealth(20, 40),
    ...enemyHealth(80),
    enemyMitigation: { armor: 1 },
    ...patch,
    gearEffects: { attackPurgeOncePerTurn: 1, ...patch.gearEffects },
    hand: [card],
  });
  return playBattleCardResolved(state, id, 0).state;
}

it("Hallowguard checks Block before Wardbreaker's Purge grants Block", () => {
  expect(
    strike("astral-arrow", { gearEffects: { blockOnPurge: 1, blockOnHolyHitWithoutBlock: 3 } }).playerStatuses.block,
  ).toBe(4);
});

it("Rimeheart grants Block for a Freeze hit begun without Block", () => {
  const next = strike("frostbolt", { gearEffects: { blockOnPurge: 1, freezeGrantsBlockAndMana: 1 } });
  expect(next.playerStatuses.block).toBe(1 + 80 - next.enemyHealth);
});

const cinder = { traits: [{ id: "cinder-skin", title: "Cinder Skin", description: "" }] };

it("The Pilgrim's Vow cleanses a Holy hit begun at full Health", () => {
  const result = strike("astral-arrow", {
    playerHealth: 40,
    currentEnemy: cinder,
    playerStatuses: { burn: 3 },
    gearEffects: { holyOnPurge: 1, holyHitCleanseAtFullHealth: 1 },
  });
  expectBattleState(result, { playerHealth: 39, playerStatuses: { burn: 0 } });
});

it("Scarfeast checks low Health before Purge retaliation", () => {
  const result = strike("slash", {
    currentEnemy: cinder,
    gearEffects: { holyOnPurge: 1, physicalLeechBelowHalfHealth: 1 },
  });
  expect(result.playerHealth).toBe(19);
});

it("Blessed Leech checks low Health before Purge retaliation", () => {
  const result = strike("astral-arrow", {
    currentEnemy: cinder,
    gearEffects: { holyOnPurge: 1 },
    talentEffects: { holyLifestealPercent: 50 },
  });
  expect(result.playerHealth).toBe(19);
});
