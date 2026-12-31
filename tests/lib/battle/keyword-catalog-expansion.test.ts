import { describe, expect, it } from "vitest";
import { effectsForAffixRolls, getGearAffixTooltipEntries, normalizeAffixRolls } from "@/lib/gear";
import { gearAffixCatalog } from "@/lib/gear/affix-catalog";
import { rollAffixValue } from "@/lib/gear/affixes";
import { dealDamageToEnemy } from "@/lib/battle/damage";
import { applyScaledLeechHealing } from "@/lib/battle/stun-leech-resolution";
import { resolveFollowUpHit } from "@/lib/battle/follow-up-hit-resolution";
import { detonateEnemyStatuses } from "@/lib/battle/dot-resolve";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { handlePostPlayCardDestination } from "@/lib/battle/card-consume";
import { addGoldWithCombatText, payKillPayouts } from "@/lib/battle/player-rewards";
import { tickEnemyPoison } from "@/lib/battle/status-ticks";
import { applyWishEffect } from "@/lib/battle/wish";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { withBattleState, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { playFromHand } from "../../fixtures/play-from-hand";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeDamageCard, makeEffectCard } from "../../fixtures/cards";

const missChance = () => 0.99;

function attack(damageType: "physical" | "nature" | "holy" | "poison", amount: number) {
  const effect = cardEffect.damage(damageType, amount);
  const card = makeTestCard({ id: `${damageType}-attack`, effects: [effect] });
  return { card, effect };
}

describe("keyword catalog expansion", () => {
  it("adds Bramblecall only when the Nature card was played without Thorns", () => {
    const { card } = attack("nature", 2);
    const state = patchBattleState({
      hand: [card],
      gearEffects: { thornsOnNatureCardWithoutThorns: 2 },
      rng: missChance,
    });
    expect(playBattleCardResolved(state, card.id, 0).state.playerStatuses.thorns).toBe(2);
    expect(
      playBattleCardResolved(withBattleState(state, { playerStatuses: { thorns: 1 } }), card.id, 0).state.playerStatuses
        .thorns,
    ).toBe(1);
    const growingCard = makeTestCard({
      id: "nature-thorns",
      effects: [cardEffect.playerStatus("thorns", 1)],
      tags: ["nature"],
    });
    expect(playFromHand(state, growingCard).state.playerStatuses.thorns).toBe(3);
  });

  it("turns Thorns retaliation into Poison and lost Armor into Stun", () => {
    const enemyAttack = makeDamageCard("physical", 4);
    const state = patchBattleState({
      ...enemyHealth(40),
      ...playerHealth(30),
      playerStatuses: { thorns: 2, armor: 2 },
      gearEffects: { poisonOnThornsDamage: 2, stunOnArmorLostToAttack: 3 },
      rng: missChance,
    });
    const result = applyEnemyAbility(state, enemyAttack, []);
    expect(result.playerStatuses.armor).toBeLessThan(2);
    expect(result.enemyStatuses.poison).toBeGreaterThan(0);
    expect(result.enemyStatuses.stun).toBeGreaterThan(0);
  });

  it("heals on combat Gold and pays Tithebound only with at least 5 Forge", () => {
    const state = patchBattleState({
      ...playerHealth(10, 20),
      gearEffects: { healOnCombatGoldGain: 2, goldOnKillWithForge: 3 },
    });
    expect(addGoldWithCombatText(state, 1, []).playerHealth).toBe(12);
    const defeated = withBattleState(state, { enemyHealth: 0, playerStatuses: { forge: 5 } });
    const rewarded = payKillPayouts(defeated, true, []);
    expect(rewarded.gold - state.gold).toBe(3);
    expect(rewarded.playerHealth).toBe(12);
    expect(payKillPayouts({ ...defeated, playerStatuses: state.playerStatuses }, true, []).gold).toBe(state.gold);
    const forgeFromPayout = patchBattleState({
      enemyHealth: 0,
      enemyStatuses: { poison: 1 },
      gearEffects: { goldOnKillWithForge: 3, goldGrantsForgeAndHoly: 1 },
      talentEffects: { goldOnPoisonedKill: 1, goldOnPoisonedKillChance: 100 },
    });
    expect(payKillPayouts(forgeFromPayout, true, []).gold).toBe(forgeFromPayout.gold + 1);
  });

  it("rewards actual Leech healing with Thorns and low-Health Stun damage", () => {
    const state = patchBattleState({
      ...playerHealth(8, 20),
      ...enemyHealth(30),
      gearEffects: { thornsOnLeechWithoutThorns: 2, stunOnLeechBelowHalfHealth: 2 },
      rng: missChance,
    });
    const healed = applyScaledLeechHealing(state, 4, []);
    expectBattleState(healed, { playerHealth: 12, playerStatuses: { thorns: 2 } });
    expect(healed.enemyHealth).toBeLessThan(30);
    const full = applyScaledLeechHealing({ ...state, playerHealth: 20 }, 4, []);
    expectBattleState(full, { playerStatuses: { thorns: 0 }, enemyHealth: 30 });
  });

  it("resolves Heartshock through enemy Block and Armor", () => {
    const state = patchBattleState({
      ...playerHealth(8, 20),
      ...enemyHealth(30),
      enemyMitigation: { block: 2, armor: 1, forge: 0 },
      gearEffects: { stunOnLeechBelowHalfHealth: 4 },
      rng: missChance,
    });
    const healed = applyScaledLeechHealing(state, 4, []);
    expectBattleState(healed, { enemyMitigation: { block: 0 }, enemyHealth: 29, enemyStatuses: { stun: 1 } });
  });

  it("keeps stored Stun buildup unspent when Heartshock is fully Blocked", () => {
    const state = patchBattleState({
      ...playerHealth(8, 20),
      ...enemyHealth(30, 100),
      enemyMitigation: { block: 20 },
      enemyStatuses: { stun: 20 },
      gearEffects: { stunOnLeechBelowHalfHealth: 4, blockOnStun: 5 },
      rng: missChance,
    });
    expectBattleState(applyScaledLeechHealing(state, 4, []), {
      enemyHealth: 30,
      enemyMitigation: { block: 16 },
      enemyStatuses: { stun: 20 },
      enemyCC: { stunSkipTurns: 0 },
      playerStatuses: { block: 0 },
    });
  });

  it("discounts an empty-hand Wish and deals Freeze damage on Wish", () => {
    const state = patchBattleState({
      ...enemyHealth(30),
      gearEffects: { nextCardDiscountOnEmptyHandWish: 1, freezeOnWish: 3 },
      rng: missChance,
    });
    const wished = applyWishEffect(state, undefined, 1, []);
    expect(wished.flags.nextCardCostReduction).toBe(1);
    const alreadyDiscounted = withBattleState(state, { flags: { nextCardCostReduction: 2 } });
    expect(applyWishEffect(alreadyDiscounted, undefined, 1, []).flags.nextCardCostReduction).toBe(3);
    expect(wished.enemyHealth).toBeLessThan(30);
    const occupied = applyWishEffect({ ...state, hand: [makeTestCard()] }, undefined, 1, []);
    expect(occupied.flags.nextCardCostReduction).toBe(0);
  });

  it("grants Armor on Consume and Holy damage only when Mana is empty", () => {
    const card = makeTestCard({ consume: true, effects: [] });
    const state = patchBattleState({
      ...enemyHealth(30),
      mana: 0,
      gearEffects: { armorOnConsume: 1, holyOnConsumeWithoutMana: 2 },
      rng: missChance,
    });
    const consumed = handlePostPlayCardDestination(state, card);
    expect(consumed.playerStatuses.armor).toBe(1);
    expect(consumed.enemyHealth).toBeLessThan(30);
    expect(handlePostPlayCardDestination({ ...state, mana: 1 }, card).enemyHealth).toBe(30);
  });

  it("grants conditional Leech, including on low-Health Physical attacks", () => {
    const nature = attack("nature", 4);
    const natureState = patchBattleState({
      ...enemyHealth(40),
      enemyStatuses: { poison: 2 },
      ...playerHealth(10, 20),
      gearEffects: { natureLeechVsPoisoned: 25 },
      rng: () => 0.24,
    });
    expect(dealDamageToEnemy(natureState, nature.card, nature.effect, []).playerHealth).toBe(12);
    expect(dealDamageToEnemy({ ...natureState, rng: () => 0.25 }, nature.card, nature.effect, []).playerHealth).toBe(
      10,
    );
    expect(
      dealDamageToEnemy(withBattleState(natureState, { enemyStatuses: { poison: 0 } }), nature.card, nature.effect, [])
        .playerHealth,
    ).toBe(10);
    const triggered = resolveFollowUpHit(
      natureState,
      { source: "player-follow-up", damageType: "nature", amount: 4 },
      [],
    );
    expect(triggered.playerHealth).toBe(12);
    expect(
      resolveFollowUpHit(
        { ...natureState, rng: () => 0.25 },
        { source: "player-follow-up", damageType: "nature", amount: 4 },
        [],
      ).playerHealth,
    ).toBe(10);
    expect(
      resolveFollowUpHit(triggered, { source: "player-follow-up", damageType: "nature", amount: 4 }, []).playerHealth,
    ).toBe(14);
    const sylvan = withBattleState(natureState, { talentEffects: { natureLeechChance: 100 } });
    expect(dealDamageToEnemy(sylvan, nature.card, nature.effect, []).playerHealth).toBe(12);
    expect(
      dealDamageToEnemy(
        withBattleState(sylvan, { gearEffects: { natureLeechVsPoisoned: 0 } }),
        nature.card,
        nature.effect,
        [],
      ).playerHealth,
    ).toBe(12);
    const boosted = withBattleState(natureState, { talentEffects: { leechHealingBonus: 1 } });
    expect(dealDamageToEnemy(boosted, nature.card, nature.effect, []).playerHealth).toBe(13);
    const blockedNature = dealDamageToEnemy(
      withBattleState(natureState, { enemyMitigation: { block: 10 } }),
      nature.card,
      nature.effect,
      [],
    );
    expect(blockedNature.playerHealth).toBe(10);
    const nativeLeechEffect = { ...nature.effect, lifesteal: true };
    const nativeLeechCard = makeEffectCard(nativeLeechEffect);
    const nativeWithRootmender = dealDamageToEnemy(natureState, nativeLeechCard, nativeLeechEffect, []);
    const nativeWithoutRootmender = dealDamageToEnemy(
      withBattleState(natureState, { gearEffects: { natureLeechVsPoisoned: 0 } }),
      nativeLeechCard,
      nativeLeechEffect,
      [],
    );
    expect(nativeWithRootmender.playerHealth).toBe(nativeWithoutRootmender.playerHealth);

    const physical = attack("physical", 4);
    const physicalState = patchBattleState({
      ...enemyHealth(40),
      ...playerHealth(8, 20),
      gearEffects: { physicalLeechBelowHalfHealth: 1 },
      rng: missChance,
    });
    expect(dealDamageToEnemy(physicalState, physical.card, physical.effect, []).playerHealth).toBeGreaterThan(8);
    expect(
      dealDamageToEnemy({ ...physicalState, playerHealth: 10 }, physical.card, physical.effect, []).playerHealth,
    ).toBe(10);
  });

  it("rolls Rootmender by rarity and normalizes legacy fixed rolls consistently", () => {
    const affix = gearAffixCatalog["nature-leech-vs-poisoned"];
    for (const [rarity, min, max] of [
      ["basic", 20, 25],
      ["astral", 30, 35],
      ["unique", 30, 35],
    ] as const) {
      expect(rollAffixValue(affix, rarity, () => 0)).toBe(min);
      expect(rollAffixValue(affix, rarity, () => 0.999)).toBe(max);
      const legacy = [{ id: "nature-leech-vs-poisoned", value: 1 }] as const;
      expect(normalizeAffixRolls(legacy, rarity)).toEqual([{ id: affix.id, value: min }]);
      expect(effectsForAffixRolls(legacy, rarity).natureLeechVsPoisoned).toBe(min);
      expect(getGearAffixTooltipEntries(legacy, rarity)[0]?.text).toBe(
        `Nature damage against Poisoned enemies has a ${min}% chance to Leech`,
      );
      expect(normalizeAffixRolls(normalizeAffixRolls(legacy, rarity), rarity)).toEqual([{ id: affix.id, value: min }]);
    }
    expect(
      effectsForAffixRolls(
        [
          { id: affix.id, value: 20 },
          { id: affix.id, value: 25 },
        ],
        "basic",
      ).natureLeechVsPoisoned,
    ).toBe(45);
  });

  it("adds flat Poison damage to direct hits and ticks against Bleeding enemies", () => {
    const poison = attack("poison", 3);
    const state = patchBattleState({
      ...enemyHealth(40),
      enemyStatuses: { bleed: 2, poison: 4 },
      gearEffects: { poisonBonusVsBleeding: 2 },
      rng: missChance,
    });
    const without = withBattleState(state, { gearEffects: { poisonBonusVsBleeding: 0 } });
    expect(dealDamageToEnemy(state, poison.card, poison.effect, []).enemyHealth).toBe(
      dealDamageToEnemy(without, poison.card, poison.effect, []).enemyHealth - 2,
    );
    expect(tickEnemyPoison(state, []).enemyHealth).toBe(tickEnemyPoison(without, []).enemyHealth - 2);
    expect(detonateEnemyStatuses(state, ["poison"], []).enemyHealth).toBe(
      detonateEnemyStatuses(without, ["poison"], []).enemyHealth - 2,
    );
  });

  it("grants Block on an unguarded Holy hit and boosts Holy damage to Stunned enemies", () => {
    const holy = attack("holy", 10);
    const state = patchBattleState({
      ...enemyHealth(40),
      enemyCC: { stunSkipTurns: 1 },
      gearEffects: { blockOnHolyHitWithoutBlock: 2, holyBonusVsStunnedPercent: 20 },
      rng: missChance,
    });
    const hit = dealDamageToEnemy(state, holy.card, holy.effect, []);
    expectBattleState(hit, { playerStatuses: { block: 2 }, enemyHealth: 28 });
    expect(
      dealDamageToEnemy(withBattleState(state, { playerStatuses: { block: 1 } }), holy.card, holy.effect, [])
        .playerStatuses.block,
    ).toBe(1);
  });
});
