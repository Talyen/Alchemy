import { describe, expect, it } from "vitest";
import { cardById, companionLibrary } from "@/lib/game-data";
import { applyCardEffects } from "@/lib/battle/effect-handlers";
import { applyBlockReward, removeHarmfulPlayerStatuses } from "@/lib/battle/player-rewards";
import { applyPlayerStatusEffect } from "@/lib/battle/status-player";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { processEnemyTraits } from "@/lib/battle/enemy-turn-traits";
import { paceCombatMagnitude } from "@/lib/battle/fight-pacing";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle, patchBattleState } from "../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";

describe("status reward interactions", () => {
  it.each([
    [{}, 12],
    [{ burn: 2, poison: 3, bleed: 4 }, 36],
  ] as const)("Panacea restores Health plus cleansing healing only for removed statuses (%j)", (statuses, health) => {
    const state = patchBattleState({
      ...playerHealth(10, 50),
      playerStatuses: statuses,
      talentEffects: { healOnStatusCleanse: 2 },
      trinketEffects: { sinEaterHealOnHarmfulStatusRemove: 6 },
    });
    const next = applyCardEffects(state, cardById["panacea-potion"]!, []);
    expect(next.playerHealth).toBe(health);
    expect(next.playerStatuses).toMatchObject({ burn: 0, poison: 0, bleed: 0 });
    expect(removeHarmfulPlayerStatuses(next, Infinity, []).playerHealth).toBe(health);
  });

  it("Tempered Guard boosts both card Block and triggered Block exactly once", () => {
    const state = patchBattleState({ playerStatuses: { forge: 6 }, talentEffects: { forgeBlockPercent: 50 } });
    expect(applyBlockReward(state, 2, []).playerStatuses.block).toBe(5);
    expect(applyPlayerStatusEffect(state, cardEffect.playerStatus("block", 2), []).playerStatuses.block).toBe(5);
    expect(applyBlockReward(state, 0, []).playerStatuses.block).toBe(0);
  });

  it("paces the combined Tempered Guard grant once", () => {
    const state = patchBattleState({
      appliesFightPacing: true,
      turn: 12,
      playerStatuses: { forge: 6 },
      talentEffects: { forgeBlockPercent: 50 },
    });
    const expected = paceCombatMagnitude(state, 5, "player");
    expect(applyBlockReward(state, 2, []).playerStatuses.block).toBe(expected);
    expect(applyPlayerStatusEffect(state, cardEffect.playerStatus("block", 2), []).playerStatuses.block).toBe(expected);
  });

  it("combines Footwork and Nimble before awarding Ironwood Buckler Thorns", () => {
    const state = patchBattleState({
      talentEffects: { dodgeBlockAmount: 2 },
      gearEffects: { blockOnDodge: 3 },
      trinketEffects: { ironwoodBucklerThornsOnBlock: 1 },
      rng: () => 0,
    });
    const result = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 4 }, [], {
      canDodge: true,
    });
    expect(result.dodged).toBe(true);
    expectBattleState(result.state, { playerStatuses: { block: 5, thorns: 1 } });
  });

  it("Second Wind still rewards depletion when Desperate Guard refills Block", () => {
    const state = regressionBattle({
      ...playerHealth(21, 40),
      playerStatuses: { block: 1 },
      talentEffects: { blockDepletedHeal: 2, healthThresholdBlockOnce: { threshold: 50, amount: 6 } },
    });
    const next = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 4 }, [], {
      canDodge: false,
    }).state;
    expectBattleState(next, { playerHealth: 20, playerStatuses: { block: 6 } });
  });

  it.each(["block refill", "healing"])("Watchdog uses depletion and Health before %s rewards", (reward) => {
    const state = regressionBattle({
      ...playerHealth(21, 40),
      playerStatuses: { block: 1 },
      ...enemyHealth(100),
      activeCompanion: companionLibrary.wolf,
      talentEffects: {
        companionAttackOnBlockDepletedBelowHalf: true,
        ...(reward === "block refill"
          ? { healthThresholdBlockOnce: { threshold: 50, amount: 6 } }
          : { blockDepletedHeal: 2 }),
      },
    });
    const next = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 4 }, [], {
      canDodge: false,
    }).state;
    expect(next.enemyHealth).toBeLessThan(100);
    expect(next.playerHealth).toBe(reward === "healing" ? 20 : 18);
  });
  it("Radiant Judgment can deplete Block without triggering Watchdog", () => {
    const state = regressionBattle({
      turn: 2,
      currentEnemy: { traits: [{ id: "radiant-judgment", title: "Radiant Judgment", description: "" }] },
      ...playerHealth(10, 40),
      playerStatuses: { block: 1 },
      activeCompanion: companionLibrary.wolf,
      talentEffects: { companionAttackOnBlockDepletedBelowHalf: true, blockDepletedHeal: 2 },
    });
    const next = processEnemyTraits(state, []);
    expectBattleState(next, { playerStatuses: { block: 0 }, playerHealth: 12 });
    expect(next.enemyHealth).toBe(state.enemyHealth);
  });

  it("does not trigger depletion rewards for partial Block loss", () => {
    const state = regressionBattle({
      ...playerHealth(10, 40),
      playerStatuses: { block: 5 },
      enemyHealth: 100,
      activeCompanion: companionLibrary.wolf,
      talentEffects: { companionAttackOnBlockDepletedBelowHalf: true },
    });
    const next = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 4 }, [], {
      canDodge: false,
    }).state;
    expectBattleState(next, { playerStatuses: { block: 1, forge: 0 }, enemyHealth: 100 });
  });
});
