import { expect, it } from "vitest";
import { cardById, enemyById } from "@/lib/game-data";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { patchBattleState } from "../../fixtures/battle";

it("the enemy has three full player turns of immunity after its last skipped turn", () => {
  for (const skip of ["stunSkipTurns", "freezeSkipTurns"] as const) {
    let state = patchBattleState({
      enemyCC: { [skip]: 1 },
      currentEnemy: enemyById.skeleton!,
      playerHealth: 100,
      playerMaxHealth: 100,
      enemyHealth: 100,
      enemyMaxHealth: 100,
      deck: Array.from({ length: 15 }, () => cardById.slash!),
      rng: () => 0.99,
    });
    for (const expected of [3, 2, 1, 0]) {
      state = endPlayerTurn(state).state;
      expect(state.enemyCC.cooldown).toBe(expected);
    }
  }
});

it("Everkeen's secondary hit preserves the next Cracked Halo bonus", () => {
  const card = cardById.slash!;
  const state = patchBattleState({
    currentEnemy: enemyById.seraph!,
    enemyHealth: 80,
    enemyMaxHealth: 80,
    gearEffects: { forgeReadiesPhysicalRepeat: 1 },
    uniqueGear: { everkeenReady: true },
    hand: [card, card],
    rng: () => 0.99,
  });
  const next = playBattleCardResolved(state, card.id, 0).state;
  expect(next.flags.crackedHaloAttackHitsThisTurn).toBe(1);
  const last = playBattleCardResolved(next, card.id, 0).state;
  expect(next.enemyHealth - last.enemyHealth).toBe((80 - next.enemyHealth) / 2 + 2);
});
