import { expect, it } from "vitest";
import { cardById, enemyById } from "@/lib/game-data";
import { resolveBattleStart } from "@/lib/battle/battle-start";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { chooseWishCard } from "@/lib/battle/wish";
import { withBattleState, patchBattleState } from "../../fixtures/battle";
import { enemyHealth } from "../../fixtures/battle-resources";

it("Lifegiving heals on the opening turn when starting below half Health", () => {
  const state = patchBattleState({ gearEffects: { healthPerTurn: 1 } });
  function opening(playerHealth: number) {
    return resolveBattleStart(
      {
        runDeck: [cardById.slash!],
        playerHealth,
        maxHealth: 40,
        currentEnemy: state.currentEnemy,
        appliesFightPacing: false,
        gearEffects: state.gearEffects,
      },
      { rng: () => 0.99 },
    ).state.playerHealth;
  }
  expect(opening(20)).toBe(20);
  expect(opening(10)).toBe(11);
});

it("Poison Trap played by dodging waits through the current enemy turn", () => {
  const state = patchBattleState({
    deck: [cardById["poison-trap"]!],
    currentEnemy: { abilityIds: ["slash"] },
    flags: { dodgeNextAttack: true },
    gearEffects: { dodgeDrawAndPlay: 1 },
    rng: () => 0.1,
  });
  const next = endPlayerTurn(state).state;
  expect(next.playerDodgeCount).toBe(1);
  expect(next.pendingTurnStartEffects).toHaveLength(1);
  const sprung = applyEnemyAbility(next, cardById.slash!, []);
  expect(sprung.pendingTurnStartEffects).toEqual([]);
  expect(sprung.enemyHealth).toBeLessThan(next.enemyHealth);

  const slash = cardById.slash!;
  const multiHit = applyEnemyAbility(
    { ...state, turnPhase: "enemy" },
    { ...slash, effects: [...slash.effects, ...slash.effects] },
    [],
  );
  expect(multiHit.enemyHealth).toBe(state.enemyHealth);
  expect(multiHit.pendingTurnStartEffects).toHaveLength(1);
});

it("Returning Flight preserves the Fire Arrow offered by Rekindle", () => {
  const arrow = { ...cardById["fire-arrow"]!, uid: 11 };
  const other = { ...cardById.fireball!, uid: 12 };
  const state = patchBattleState({
    discard: [arrow, other],
    nextCardUid: 20,
    deck: [cardById.rekindle!, cardById.slash!],
    currentEnemy: { abilityIds: ["slash"] },
    rng: () => 0.1,
    flags: { dodgeNextAttack: true },
    uniqueGear: { lastArcheryUid: arrow.uid },
    gearEffects: { recoverLastArcheryCard: 1, dodgeDrawAndPlay: 1 },
  });
  const next = endPlayerTurn(state).state;
  expect(next.wishOptions?.map((card) => card.uid)).toEqual([11, 12]);
  for (const pick of [arrow, other]) {
    const chosen = chooseWishCard(next, pick.id, pick.uid);
    expect(chosen.hand.filter((card) => card.id === arrow.id)).toEqual([arrow]);
    expect(chosen.hand).toContainEqual(pick);
    expect(chosen.uniqueGear.returningFlightUids).toContain(arrow.uid);
  }
});

it("Toxic Shock weakens the Inquisitor's Condemn follow-up as well as the main hit", () => {
  const state = patchBattleState({
    turn: 24,
    appliesFightPacing: true,
    playerHealth: 45,
    playerMaxHealth: 100,
    ...enemyHealth(80, 100),
    currentEnemy: enemyById.inquisitor!,
  });
  const card = cardById.smite!;
  function holy(weakenNextAttack: boolean) {
    const before = withBattleState(state, { reactions: { weakenNextAttack } });
    const ordinary = applyEnemyAbility(withBattleState(before, { currentEnemy: { traits: [] } }), card, []);
    return ordinary.playerHealth - applyEnemyAbility(before, card, []).playerHealth;
  }
  expect(holy(false)).toBe(3);
  expect(holy(true)).toBe(2);
});
