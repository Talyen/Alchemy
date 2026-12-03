import { createStarterDraftChoices } from "@/lib/starter-draft";
import { createSeededRng } from "@/lib/rng";
import { expect, it } from "vitest";
import { cardById } from "@/lib/game-data";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { patchBattleState } from "../../fixtures/battle";

it("Soothing Balm heals a surviving hero knocked back to one Health during Death's Door", () => {
  const state = patchBattleState({
    playerHealth: 3,
    deathsDoorActive: true,
    deathsDoorUsed: true,
    flags: { balmHealing: 3 },
  });
  const hit = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 5 }, [], {
    canDodge: false,
  });
  expect(hit.healthDamage).toBe(2);
  expect(hit.state.playerHealth).toBe(4);
  expect(hit.state.flags.balmHealing).toBe(0);
});

it("Bloodember shares Blood Groove with Burn against an unbled enemy", () => {
  const card = cardById["fire-arrow"]!;
  const state = patchBattleState({
    hand: [card],
    enemyHealth: 30,
    enemyMaxHealth: 30,
    rng: () => 0.99,
    gearEffects: { sharedBurnBleedBonuses: 1, bleedAttackBonusVsUnbled: 2 },
  });
  const noGroove = playBattleCardResolved(
    { ...state, gearEffects: { ...state.gearEffects, bleedAttackBonusVsUnbled: 0 } },
    card.id,
    0,
  ).state;
  expect(playBattleCardResolved(state, card.id, 0).state.enemyHealth).toBe(noGroove.enemyHealth - 2);
});

it("Deepwell remembers full Mana when Bladedance adds a Mana Crystal during the enemy attack", () => {
  const state = patchBattleState({
    mana: 3,
    maxMana: 3,
    playerStatuses: { block: 10 },
    currentEnemy: { abilityIds: ["slash", "stab", "burning-blade"], traits: [] },
    gearEffects: { dodgeChance: 70, dodgeDrawAndPlay: 1, fullManaBlockRetentionPercent: 70 },
    deck: [cardById["mana-crystals"]!],
    rng: () => 0,
  });
  const next = endPlayerTurn(state).state;
  expect(next.maxMana).toBe(4);
  expect(next.playerStatuses.block).toBe(7);
});

it("a surviving enemy resolves Holy Retribution before Everkeen repeats Slash", () => {
  const card = cardById.slash!;
  const state = patchBattleState({
    hand: [card],
    currentEnemy: { traits: [{ id: "holy-retribution", title: "Holy Retribution", description: "" }] },
    enemyHealth: 6,
    enemyMaxHealth: 6,
    playerHealth: 1,
    deathsDoorUsed: true,
    gearEffects: { forgeReadiesPhysicalRepeat: 1 },
    uniqueGear: { everkeenReady: true },
    rng: () => 0.99,
  });
  const next = playBattleCardResolved(state, card.id, 0).state;
  expect(next.playerHealth).toBe(0);
  expect(next.enemyHealth).toBe(2);
});

it("the Wildcard starter draft can offer Poison Trap as its reusable attack", () => {
  const offered = Array.from({ length: 256 }, (_, seed) => createStarterDraftChoices([], createSeededRng(seed))[0]?.id);
  expect(offered).toContain("poison-trap");
});
