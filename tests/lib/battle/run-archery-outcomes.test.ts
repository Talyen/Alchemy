import { expect, it } from "vitest";
import { getTransmutationVariants } from "@/lib/alchemist/transmutation";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { processArcheryEchoes } from "@/lib/battle/unique-card-effects";
import { cardById } from "@/lib/game-data";
import { patchBattleState } from "../../fixtures/battle";

it("Trophy Shot pays when Wardbreaker's Purge defeats the target of an Archery hit", () => {
  const arrow = cardById["fire-arrow"]!;
  const state = patchBattleState({
    hand: [arrow],
    gold: 0,
    enemyHealth: 1,
    enemyMitigation: { armor: 1 },
    gearEffects: { attackPurgeOncePerTurn: 1, holyOnPurge: 1 },
    talentEffects: { goldOnArcheryKill: 2 },
    rng: () => 0.99,
  });
  const next = playBattleCardResolved(state, arrow.id, 0).state;
  expect(next.enemyHealth).toBe(0);
  expect(next.gold).toBe(2);
});

it("Piercing Shot's first Archery hit spends its bonus against Block", () => {
  const arrow = cardById["fire-arrow"]!;
  const state = patchBattleState({
    hand: [arrow, arrow],
    mana: 3,
    enemyHealth: 50,
    enemyMaxHealth: 50,
    enemyMitigation: { block: 2 },
    talentEffects: { archeryDamageBonus: 1, archeryArmorRemoval: 1 },
    rng: () => 0.99,
  });
  const first = playBattleCardResolved(state, arrow.id, 0).state;
  expect(first.enemyHealth).toBe(50);
  expect(first.enemyMitigation.block).toBe(0);
  expect(playBattleCardResolved(first, arrow.id, 0).state.enemyHealth).toBe(49);
});

it("Returning Gale keeps Follow-through when an Archery hit scales with Block", () => {
  const source = cardById["blessed-aegis"]!;
  const arrow = getTransmutationVariants(source, "archery", [source])[0]!.result;
  const state = patchBattleState({
    hand: [arrow],
    enemyHealth: 50,
    enemyMaxHealth: 50,
    playerStatuses: { block: 6 },
    talentEffects: { archerySecondCardDamage: 1 },
    flags: { archeryCardsPlayedThisTurn: 1 },
    gearEffects: { archeryEchoNextTurn: 1 },
    rng: () => 0.99,
  });
  const first = playBattleCardResolved(state, arrow.id, 0).state;
  expect(first.enemyHealth).toBe(45);
  expect(processArcheryEchoes(first, []).enemyHealth).toBe(42);
  const lessBlock = { ...first, playerStatuses: { ...first.playerStatuses, block: 4 } };
  expect(processArcheryEchoes(lessBlock, []).enemyHealth).toBe(43);
});
