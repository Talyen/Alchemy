import { expect, it } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { withBattleState, regressionBattle } from "../../fixtures/battle";
import { enemyHealth } from "../../fixtures/battle-resources";
import { damageText } from "../../fixtures/combat-text";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeDamageCard } from "../../fixtures/cards";

it("stops a Physical hit's riders when its Bleed conversion draw suffers fatal retaliation", () => {
  const card = makeDamageCard("physical", 5, { uid: 1 });
  const state = regressionBattle({
    hand: [card],
    playerHealth: 1,
    deathsDoorUsed: true,
    ...enemyHealth(30, 100),
    enemyStatuses: { bleed: 20 },
    currentEnemy: { traits: [{ id: "cinder-skin", title: "Cinder Skin", description: "" }] },
    flags: { nextHitCrit: true },
    talentEffects: { physicalBleedChance: 100, drawOnBleedDamageChance: 100 },
    gearEffects: { goldOnKill: 7 },
  });
  const resolution = playBattleCardResolved(
    withBattleState(state, { gearEffects: { physicalCritDetonatesBleed: 1 } }),
    card.id,
    0,
  );
  const result = resolution.state;
  expectBattleState(result, { playerHealth: 0, enemyHealth: 17, enemyStatuses: { bleed: 20 }, gold: 0 });
  expect(resolution.combatTexts).toEqual(
    expect.arrayContaining([expect.objectContaining(damageText("enemy", "physical", 10))]),
  );
  expect(state.enemyStatuses.bleed).toBe(20);
});
