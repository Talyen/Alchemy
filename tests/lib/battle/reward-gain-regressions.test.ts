import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { resolveStunTrigger } from "@/lib/battle/stun-leech-resolution";
import { applyDodgeTalentStatuses } from "@/lib/battle/dodge-talent-rewards";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { applyCardEffects } from "@/lib/battle/effect-handlers";
import type { CombatTextEvent } from "@/lib/battle/types";
import { regressionBattle, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { statusText } from "../../fixtures/combat-text";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";

describe("rewards track actual gains", () => {
  it("Thunderstone Nature damage can pay Seed Money, capped to actual Health lost", () => {
    const state = patchBattleState({
      ...enemyHealth(3, 40),
      enemyStatuses: { stun: 100 },
      talentEffects: { goldOnNatureDamageChance: 10 },
      trinketEffects: { thunderstoneDamageOnStun: 6 },
      rng: () => 0.01,
    });
    const next = resolveStunTrigger(state, []);
    expect(next.enemyHealth).toBe(0);
    expect(next.gold - state.gold).toBe(3);
  });

  it("Unburdened pays Cleansing Status for both Stun and Freeze removed", () => {
    const state = patchBattleState({
      ...playerHealth(10, 40),
      playerStatuses: { stun: 1, freeze: 1 },
      talentEffects: computeTalentEffects({ dodge: ["dodge-unburdened"], health: ["health-max-2"] }),
    });
    const next = applyDodgeTalentStatuses(state, []);
    expect(next.playerStatuses).toMatchObject({ stun: 0, freeze: 0 });
    expect(next.playerHealth).toBe(14);
  });

  it("Counterplate fires after Armor breaks even when Reactive Guard grants Block", () => {
    const state = patchBattleState({
      ...playerHealth(20, 40),
      playerStatuses: { armor: 1 },
      talentEffects: computeTalentEffects({ armor: ["armor-break-block", "armor-block-burst"] }),
      gearEffects: { stunOnArmorLostToAttack: 2 },
      ...enemyHealth(100),
      rng: () => 0.05,
    });
    const next = applyEnemyAbility(state, makeDamageCard("physical", 2), []);
    expectBattleState(next, { playerStatuses: { armor: 0, block: 3 }, enemyHealth: 98, enemyStatuses: { stun: 2 } });
  });

  it("Second Wind cannot erase Briarplate's reward for Thorns damage", () => {
    const state = regressionBattle({
      ...playerHealth(20, 40),
      playerStatuses: { thorns: 2 },
      ...enemyHealth(51, 100),
      currentEnemy: { traits: [{ id: "second-wind", title: "Second Wind", description: "" }] },
      gearEffects: { armorOnThornsDamage: 2, healOnFirstThornsDamageEachTurn: 3, poisonOnThornsDamage: 2 },
    });
    const next = applyEnemyAbility(state, makeDamageCard("physical", 1), []);
    expect(next.flags.secondWindTriggered).toBe(true);
    expect(next.enemyHealth).toBeGreaterThan(state.enemyHealth);
    expectBattleState(next, {
      playerStatuses: { armor: 2 },
      playerHealth: 22,
      flags: { spitefulHealedThisTurn: true },
      enemyStatuses: { poison: 2 },
    });
  });

  it("fully blocked Thorns cannot grant damage rewards", () => {
    const state = regressionBattle({
      ...playerHealth(20, 40),
      playerStatuses: { thorns: 2 },
      enemyMitigation: { block: 20 },
      gearEffects: { armorOnThornsDamage: 2, healOnFirstThornsDamageEachTurn: 3, poisonOnThornsDamage: 2 },
    });
    const next = applyEnemyAbility(state, makeDamageCard("physical", 1), []);
    expectBattleState(next, {
      playerStatuses: { armor: 0 },
      playerHealth: 19,
      flags: { spitefulHealedThisTurn: false },
      enemyStatuses: { poison: 0 },
    });
  });

  it.each(["draw", "random"])("%s draw feedback includes cards reserved beyond the full hand", (mode) => {
    const card = mode === "random" ? cardById["roll-the-dice"]! : makeEffectCard(cardEffect.drawCards(2));
    const state = regressionBattle({
      hand: Array.from({ length: 7 }, () => makeTestCard()),
      deck: Array.from({ length: 2 }, () => makeTestCard()),
    });
    const texts: CombatTextEvent[] = [];
    const next = applyCardEffects(state, card, texts);
    expect(next.pendingHandCards).toHaveLength(2);
    expect(texts).toContainEqual(statusText("player", "draw", 2));
  });
});
