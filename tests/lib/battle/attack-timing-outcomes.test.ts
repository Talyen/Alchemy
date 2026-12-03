import { expect, it, vi } from "vitest";
import { cardById, companionLibrary, enemyById } from "@/lib/game-data";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { patchBattleState } from "../../fixtures/battle";

it("Bramblecall checks Thorns before Dance of Blades pays for Thorn Volley", () => {
  const state = patchBattleState({
    deck: [cardById["thorn-volley"]!],
    playerStatuses: { thorns: 2 },
    flags: { dodgeNextAttack: true },
    enemyHealth: 60,
    enemyMaxHealth: 60,
    gearEffects: { dodgeDrawAndPlay: 1, thornsOnNatureCardWithoutThorns: 2 },
    rng: vi.fn(() => 0.99).mockReturnValueOnce(0),
  });
  const result = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 1 }, [], {
    canDodge: true,
  });
  expect(result.state.discard.concat(result.state.deck).some((card) => card.id === "thorn-volley")).toBe(true);
  expect(result.state.enemyHealth).toBe(56);
  expect(result.state.playerStatuses.thorns).toBe(0);
});

it("Holy Retribution interrupts a full-card repeat when the first copy defeats the hero", () => {
  const card = cardById.slash!;
  const state = patchBattleState({
    hand: [card],
    flags: { playNextCardTwice: true },
    deathsDoorUsed: true,
    playerHealth: 1,
    enemyHealth: 5,
    enemyMaxHealth: 40,
    currentEnemy: { traits: [{ id: "holy-retribution", title: "Holy Retribution", description: "" }] },
    rng: () => 0.99,
  });
  const next = playBattleCardResolved(state, card.id, 0).state;
  expect(next.playerHealth).toBe(0);
  expect(next.enemyHealth).toBeGreaterThan(0);
});

it("Cracked Halo grants its damage bonus only during the player turn", () => {
  const state = patchBattleState({
    turnPhase: "enemy",
    currentEnemy: enemyById.seraph!,
    activeCompanion: companionLibrary.skeleton,
    flags: { crackedHaloAttackHitsThisTurn: 1, dodgeNextAttack: true },
    talentEffects: { companionAttacksOnDodge: true },
    enemyHealth: 60,
    enemyMaxHealth: 60,
    rng: vi.fn(() => 0.99).mockReturnValueOnce(0),
  });
  const result = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 1 }, [], {
    canDodge: true,
  });
  expect(result.state.enemyHealth).toBe(59);
});

it("Wildwood Thorns retaliates on a missed first attack before its repeat can kill", () => {
  const card = cardById.slash!;
  const state = patchBattleState({
    hand: [card],
    flags: { playNextCardTwice: true, legacyEnemyThornsReady: true },
    enemyStatuses: { thorns: 1 },
    deathsDoorUsed: true,
    playerHealth: 1,
    enemyHealth: 1,
    enemyMaxHealth: 40,
    currentEnemy: { traits: [{ id: "thorns", title: "Thorns", description: "" }] },
    rng: vi.fn(() => 0.99).mockReturnValueOnce(0),
  });
  const next = playBattleCardResolved(state, card.id, 0).state;
  expect(next.playerHealth).toBe(0);
  expect(next.enemyHealth).toBe(1);
});
