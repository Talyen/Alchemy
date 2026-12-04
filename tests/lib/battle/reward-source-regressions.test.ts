import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { withBattleState, dealDamage, patchBattleState, regressionBattle } from "../../fixtures/battle";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { applyCardEffects } from "@/lib/battle/effect-handlers";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { repeatUniqueCardDamage } from "@/lib/battle/unique-card-effects";
import { applyHealingWithCombatText } from "@/lib/battle/player-rewards";
import { companionLibrary } from "@/lib/game-data";
import { expectBattleState } from "../../helpers/battle-assertions";
import { playerHealth, manaPool, enemyHealth } from "../../fixtures/battle-resources";

describe("combat reward sources", () => {
  it("Blood Debt grants Gold for Health restored by queued Bleed Leech", () => {
    const state = patchBattleState({
      ...playerHealth(10, 26),
      enemyStatuses: { bleed: 4 },
      pendingBleedLeechHealing: 4,
      talentEffects: { leechGoldChance: 100 },
    });
    const next = tickEnemyStatuses(state, []);
    expect(next.playerHealth).toBe(12);
    expect(next.gold - state.gold).toBe(2);
  });

  it("Mana Siphon and Siphoning gear reward Poison Leech", () => {
    const state = patchBattleState({
      rng: () => 0,
      ...manaPool(0, 5),
      playerHealth: 10,
      enemyStatuses: { poison: 4 },
      talentEffects: { poisonLeechChance: 100, manaOnLeechChance: 100 },
      gearEffects: { manaOnLeechChance: 100 },
    });
    expect(tickEnemyStatuses(state, []).mana).toBe(2);
  });

  it("direct Leech grants each Mana reward once even at full Health", () => {
    const state = regressionBattle({
      ...manaPool(0, 5),
      talentEffects: { manaOnLeechChance: 100 },
      gearEffects: { manaOnLeechChance: 100 },
    });
    const card = makeEffectCard(cardEffect.damage("physical", 4, { lifesteal: true }));
    expect(dealDamage(state, card).mana).toBe(2);
  });

  it("Golden Crucible converts Gold using one nonrecursive grant without pacing", () => {
    const state = regressionBattle({
      rng: () => 0,
      playerHealth: 10,
      playerStatuses: { forge: 0, burn: 1 },
      appliesFightPacing: true,
      talentEffects: { forgeBurningBonusChance: 100, forgeBonusChance: 100, forgeLowHealthBonusChance: 100 },
      gearEffects: { goldGrantsForgeAndHoly: 1 },
    });
    const result = applyCardEffects(state, makeEffectCard(cardEffect.gainGold(5)), []);
    expect(result.playerStatuses.forge).toBe(4);
    expect(result.gold).toBe(state.gold + 5);
    expect(result.enemyHealth).toBe(state.enemyHealth);
    expect(result.enemyStatuses.burn).toBe(0);
  });

  it("Second Wind cannot cancel Companion attack healing", () => {
    const state = regressionBattle({
      ...enemyHealth(51, 100),
      currentEnemy: { traits: [{ id: "second-wind", title: "Second Wind", description: "" }] },
      activeCompanion: companionLibrary.bear,
      talentEffects: { companionDamage: 2 },
      gearEffects: { healOnCompanionAttack: 2 },
      ...playerHealth(4, 30),
    });
    const result = processCompanionTurnStart(state, []);
    expect(result.flags.secondWindTriggered).toBe(true);
    expect(result.enemyHealth).toBeGreaterThan(state.enemyHealth);
    expect(result.playerHealth).toBe(6);
    const blocked = processCompanionTurnStart(withBattleState(state, { enemyMitigation: { block: 100 } }), []);
    expect(blocked.playerHealth).toBe(4);
  });
});

describe("combat healing regressions", () => {
  it.each(["tick", "hit"])("Poison Leech excludes overkill from a %s", (source) => {
    const state = patchBattleState({
      enemyHealth: 3,
      playerHealth: 10,
      enemyStatuses: { poison: 20 },
      talentEffects: { poisonLeechChance: 100 },
    });
    const result =
      source === "tick"
        ? tickEnemyStatuses(state, [])
        : dealDamage({ ...state, rng: () => 0.99 }, makeDamageCard("poison", 20));
    expect(result.playerHealth).toBe(12);
  });

  it("gear-repeated explicit card Leech triggers Clean Slate", () => {
    const state = regressionBattle({
      ...playerHealth(29, 30),
      playerStatuses: { poison: 3 },
      talentEffects: { cleanseOnCardOverheal: true, nextHolyFreeOnCleanse: true },
    });
    const card = makeEffectCard(cardEffect.damage("physical", 6, { lifesteal: true }));
    const result = repeatUniqueCardDamage(state, card, []);
    expectBattleState(result, { playerHealth: 30, playerStatuses: { poison: 0 }, flags: { nextHolyCardFree: true } });
  });

  it("Profane Blood triggers Second Wind on a surviving half-Health crossing", () => {
    const state = patchBattleState({
      ...enemyHealth(51, 100),
      playerHealth: 10,
      currentEnemy: {
        traits: [
          { id: "blood-countess", title: "Profane Blood", description: "" },
          { id: "second-wind", title: "Second Wind", description: "" },
        ],
      },
    });
    const result = applyHealingWithCombatText(state, 1, []);
    expect(result.flags.secondWindTriggered).toBe(true);
    expect(result.enemyHealth).toBeGreaterThan(50);
    const repeated = applyHealingWithCombatText(result, 1, []);
    expect(repeated.enemyHealth).toBe(result.enemyHealth - 3);
  });
});
