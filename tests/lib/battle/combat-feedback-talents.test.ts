import { describe, expect, it } from "vitest";
import { computeTalentEffects } from "@/lib/game-data";
import { computeCardDamageToEnemy } from "@/lib/battle/damage-calc";
import { applyWishEffect } from "@/lib/battle/wish";
import { applyLifestealAndPlayerHitTriggers } from "@/lib/battle/follow-up-hit-resolution";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { WISH_CHOICE_COUNT } from "@/lib/game-constants";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle, type BattleStatePatch } from "../../fixtures/battle";
import { makeDamageCard, makeEffectCard, makeTestCard } from "../../fixtures/cards";
import { playFromHand as play } from "../../fixtures/play-from-hand";
import { damageText } from "../../fixtures/combat-text";
import { expectCombatText, expectBattleState } from "../../helpers/battle-assertions";
import { playerHealth, enemyHealth, manaPool } from "../../fixtures/battle-resources";

function battle(patch: BattleStatePatch = {}) {
  return regressionBattle({
    ...enemyHealth(100),
    ...playerHealth(10, 40),
    currentEnemy: { traits: [] },
    ...manaPool(20),
    ...patch,
  });
}

function resume(state: ReturnType<typeof battle>) {
  return { ...PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(state))), rng: () => 0.99 };
}
const holy = makeDamageCard("holy", 1);
const wish = makeEffectCard(cardEffect.wish(1));
const intervention = computeTalentEffects({ holy: ["holy-wish-chance"] });
const cull = computeTalentEffects({ leech: ["leech-cull-weak"] });

describe("Divine Intervention", () => {
  it("does not Wish when Block absorbs all Holy damage", () => {
    const result = play(
      battle({
        talentEffects: { ...intervention, holyWishChance: 100 },
        enemyMitigation: { block: 20 },
      }),
      holy,
    );
    expect(result.state.enemyHealth).toBe(100);
    expect(result.state.wishOptions).toBeNull();
    expect(result.state.wishQueue).toEqual([]);
  });

  it("Wishes from positive Holy damage", () => {
    const result = play(battle({ talentEffects: intervention, rng: () => 0.05 }), holy);
    expect(result.state.wishOptions).toHaveLength(WISH_CHOICE_COUNT);
  });

  it("queues a separate Wish when the same card also contains a Wish", () => {
    const card = makeEffectCard(...holy.effects, cardEffect.wish(1));
    const next = play(battle({ talentEffects: intervention, rng: () => 0.05 }), card).state;
    expect(next.wishOptions).toHaveLength(WISH_CHOICE_COUNT);
    expect(next.wishQueue.map((options) => options.length)).toEqual([WISH_CHOICE_COUNT]);
  });

  it("preserves prebuilt and queued Wish choices through resume", () => {
    const initial = applyWishEffect(battle({ talentEffects: intervention }), wish, 1, []);
    const next = applyWishEffect(initial, wish, 2, []);
    expect(next.wishOptions).toBe(initial.wishOptions);
    expect(next.wishQueue.map((options) => options.length)).toEqual([WISH_CHOICE_COUNT, WISH_CHOICE_COUNT]);
    const restored = resume(next);
    expect(restored.wishOptions).toEqual(next.wishOptions);
    expect(restored.wishQueue).toEqual(next.wishQueue);
  });
});

describe("Cull the Weak", () => {
  const leech = makeEffectCard(cardEffect.damage("physical", 8, { lifesteal: true }));
  it.each([
    [51, 8, 4],
    [50, 8, 4],
    [49, 10, 5],
  ] as const)(
    "checks the strict half-Health threshold at %i Health and retains Physical damage and Leech",
    (health, damage, healing) => {
      const result = play(battle({ enemyHealth: health, talentEffects: cull }), leech);
      expect(result.state.enemyHealth).toBe(health - damage);
      expect(result.state.playerHealth).toBe(10 + healing);
      expectCombatText(result.combatTexts, damageText("enemy", "physical", damage));
      expect(result.combatTexts).not.toContainEqual(expect.objectContaining({ stat: "holy" }));
    },
  );

  it("rechecks each hit as the same card crosses below half Health", () => {
    const card = makeEffectCard(...leech.effects, ...leech.effects);
    const result = play(battle({ enemyHealth: 54, talentEffects: cull }), card);
    expectBattleState(result.state, { enemyHealth: 36, playerHealth: 19 });
    expectCombatText(result.combatTexts, damageText("enemy", "physical", 18));
  });

  it("uses additive percentages and ordinary rounding and mitigation, excluding companion and incidental hits", () => {
    const effect = cardEffect.damage("physical", 7, { lifesteal: true });
    const card = makeTestCard({ consume: true, effects: [effect] });
    const initial = battle({
      enemyHealth: 49,
      talentEffects: { ...cull, consumeDamageBonusPercent: 20 },
      enemyMitigation: { block: 2 },
    });
    expect(computeCardDamageToEnemy(initial, effect, card).modifiedDamage).toBe(8);
    expect(
      computeCardDamageToEnemy(initial, effect, card, {
        origin: "companion",
        manaAtStart: initial.mana,
      }).modifiedDamage,
    ).toBe(6);
    expect(computeCardDamageToEnemy(initial, effect).modifiedDamage).toBe(5);
    expect(applyLifestealAndPlayerHitTriggers(initial, 8, []).enemyHealth).toBe(49);
  });
});

it("feedback talent save compatibility preserves active Holy/Wish rewards and defaults while dropping retired fields", () => {
  const saved = JSON.parse(
    JSON.stringify(
      battle({
        enemyHealth: 40,
        talentEffects: { holyWishChance: 100 },
      }),
    ),
  );
  saved.flags.nextWishExtraChoice = true;
  saved.flags.consumeDrawUsedThisTurn = true;
  saved.talentEffects.leechHolyDamageVsLowHealth = 1;
  saved.talentEffects.wishExtraChoiceAfterHolyCard = true;
  saved.talentEffects.uncappedDrawOnConsume = 1;
  delete saved.talentEffects.leechCardDamageVsLowHealthPercent;
  const restored = { ...PersistedBattleStateSchema.parse(saved), rng: () => 0.99 };
  expect(restored.flags).not.toHaveProperty("nextWishExtraChoice");
  expect(restored.flags).not.toHaveProperty("consumeDrawUsedThisTurn");
  expect(restored.talentEffects).not.toHaveProperty("wishExtraChoiceAfterHolyCard");
  expect(restored.talentEffects).not.toHaveProperty("uncappedDrawOnConsume");
  expect(restored.talentEffects.leechCardDamageVsLowHealthPercent).toBe(0);
  expect(play(restored, holy).state.wishOptions).toHaveLength(WISH_CHOICE_COUNT);
  expect(restored.talentEffects).not.toHaveProperty("leechHolyDamageVsLowHealth");
  expect(applyLifestealAndPlayerHitTriggers(restored, 8, []).enemyHealth).toBe(restored.enemyHealth);
  expect(intervention.holyWishChance).toBe(10);
});
