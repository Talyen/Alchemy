import { describe, expect, it } from "vitest";
import { regressionBattle, patchBattleState } from "../../fixtures/battle";
import { dealDamage, makeCombatTexts, makeEffect } from "../../fixtures/battle";
import { applyLifestealAndPlayerHitTriggers } from "@/lib/battle/follow-up-hit-resolution";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { cardById } from "@/lib/game-data";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { detonateEnemyStatuses } from "@/lib/battle/dot-resolve";
import { playerHealth } from "../../fixtures/battle-resources";
import { healText } from "../../fixtures/combat-text";
import { expectCombatText, expectBattleState } from "../../helpers/battle-assertions";
import { makeEffectCard } from "../../fixtures/cards";

it.each([
  [5, 1],
  [10, 0.5],
])(
  "dealDamageToEnemy — lifesteal rounds damage %i Leech and its healing multiplier %s separately",
  (damage, multiplier) => {
    const state = regressionBattle({ playerHealth: 20, talentEffects: { healMultiplier: multiplier } });
    const card = makeEffectCard(makeEffect("physical", damage, { lifesteal: true }));
    const texts = makeCombatTexts();
    const result = dealDamage(state, card, texts);
    expect(result.playerHealth).toBe(23);
    expectCombatText(texts, healText("player", "health", 3));
    expect(state.playerHealth).toBe(20);
  },
);

it.each([14, 15, 16])("low-health Leech bonuses requires strictly below half Health at %s/30", (health) => {
  const desperate = patchBattleState({
    playerHealth: health,
    playerMaxHealth: 30,
    talentEffects: { leechDesperateMultiplier: 20 },
  });
  expect(applyLifestealAndPlayerHitTriggers(desperate, 10, []).playerHealth - health).toBe(health < 15 ? 6 : 5);
});

describe("card Leech resolution", () => {
  it.each([0.4, 0.99])("Fangs bypasses Armor and retains deferred Bleed Leech at RNG %s", (roll) => {
    const card = cardById.fangs!;
    const state = patchBattleState({
      hand: [card],
      ...playerHealth(39, 40),
      enemyHealth: 100,
      enemyMaxHealth: 100,
      enemyMitigation: { armor: 9 },
      playerStatuses: { poison: 4 },
      talentEffects: { cleanseOnCardOverheal: true },
      rng: () => roll,
    });
    const hit = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(hit, {
      enemyHealth: 98,
      enemyStatuses: { bleed: 2 },
      playerHealth: 40,
      playerStatuses: { poison: 4 },
      pendingCardBleedLeechHealing: 2,
    });
    expect(tickEnemyStatuses(hit, []).playerStatuses.poison).toBe(0);
    expect(detonateEnemyStatuses(hit, ["bleed"], []).playerStatuses.poison).toBe(0);
    expect(tickEnemyStatuses({ ...hit, pendingCardBleedLeechHealing: 0 }, []).playerStatuses.poison).toBe(4);
  });

  it.each([
    { enemyHealth: 1, restoredHealth: 1 },
    { enemyHealth: 10, restoredHealth: 2 },
  ])(
    "Venom Fangs Leech caps restoration at Poison Health loss with $enemyHealth enemy Health",
    ({ enemyHealth, restoredHealth }) => {
      const card = cardById["venom-fangs"]!;
      const state = regressionBattle({
        hand: [card],
        enemyHealth,
        playerHealth: 10,
        gearEffects: { flatPoisonDamage: 3 },
      });
      const result = playBattleCardResolved(state, card.id, 0).state;
      expect(result.enemyHealth).toBe(Math.max(0, enemyHealth - 4));
      expect(result.playerHealth).toBe(10 + restoredHealth);
    },
  );
});
