import { expect, it } from "vitest";
import { getTransmutationVariants } from "@/lib/alchemist/transmutation";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { processArcheryEchoes } from "@/lib/battle/unique-card-effects";
import { cardById } from "@/lib/game-data";
import { withBattleState, regressionBattle } from "../../fixtures/battle";
import { enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";

it("Trophy Shot pays when Wardbreaker's Purge defeats the target of an Archery hit", () => {
  const arrow = cardById["fire-arrow"]!;
  const state = regressionBattle({
    hand: [arrow],
    gold: 0,
    enemyHealth: 1,
    enemyMitigation: { armor: 1 },
    gearEffects: { attackPurgeOncePerTurn: 1, holyOnPurge: 1 },
    talentEffects: { goldOnArcheryKill: 2 },
  });
  const next = playBattleCardResolved(state, arrow.id, 0).state;
  expectBattleState(next, { enemyHealth: 0, gold: 2 });
});

it("Piercing Shot's first Archery hit spends its bonus against Block", () => {
  const arrow = cardById["fire-arrow"]!;
  const state = regressionBattle({
    hand: [arrow, arrow],
    mana: 3,
    ...enemyHealth(50),
    enemyMitigation: { block: 2 },
    talentEffects: { archeryDamageBonus: 1, archeryArmorRemoval: 1 },
  });
  const first = playBattleCardResolved(state, arrow.id, 0).state;
  expectBattleState(first, { enemyHealth: 50, enemyMitigation: { block: 0 } });
  expect(playBattleCardResolved(first, arrow.id, 0).state.enemyHealth).toBe(49);
});

it("Returning Gale keeps Follow-through when an Archery hit scales with Block", () => {
  const source = cardById["blessed-aegis"]!;
  const arrow = getTransmutationVariants(source, "archery", [source])[0]!.result;
  const state = regressionBattle({
    hand: [arrow],
    ...enemyHealth(50),
    playerStatuses: { block: 6 },
    talentEffects: { archerySecondCardDamage: 1 },
    flags: { archeryCardsPlayedThisTurn: 1 },
    gearEffects: { archeryEchoNextTurn: 1 },
  });
  const first = playBattleCardResolved(state, arrow.id, 0).state;
  expect(first.enemyHealth).toBe(45);
  expect(processArcheryEchoes(first, []).enemyHealth).toBe(42);
  const lessBlock = withBattleState(first, { playerStatuses: { block: 4 } });
  expect(processArcheryEchoes(lessBlock, []).enemyHealth).toBe(43);
});
