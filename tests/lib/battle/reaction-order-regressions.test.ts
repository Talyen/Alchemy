import { describe, expect, it } from "vitest";
import {
  cardById,
  companionLibrary,
  defaultCompanionBondLevels,
  enemyById,
  getCompanionDescriptionLines,
} from "@/lib/game-data";
import { getEffectiveCardDescriptionLines } from "@/lib/game-data/card-description";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { processEnemyDamageEffect } from "@/lib/battle/enemy-attack-damage";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { createBattleStartState } from "@/lib/battle/battle-setup";
import { getBattleCompanionDamageModifiers } from "@/lib/battle/companion-scaling";
import { setEnemyStatus } from "@/lib/battle/status-state";
import { makeTestCard, regressionBattle as battle } from "../../fixtures/battle";
import { playFromHand } from "../../fixtures/play-from-hand";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { damageText } from "../../fixtures/combat-text";
import { expectCombatText, expectBattleState } from "../../helpers/battle-assertions";
import { makeDamageCard, makeEffectCard } from "../../fixtures/cards";

describe("card and turn reaction ordering", () => {
  it("Smoke Screen ignores Burn applied by an earlier reaction to the same Dodge", () => {
    const enemy = Object.values(enemyById).find((entry) => entry.traits.some(({ id }) => id === "cinder-skin"))!;
    const dodge = (burnOnDodgeBurning: number, burn: number) => {
      const result = resolveEnemyAttackHit(
        battle({
          enemyHealth: 100,
          enemyMaxHealth: 100,
          ...playerHealth(1, 40),
          currentEnemy: { ...enemy, traits: enemy.traits.filter(({ id }) => id === "cinder-skin") },
          playerStatuses: { block: 1 },
          enemyStatuses: { burn },
          flags: { dodgeNextAttack: true },
          gearEffects: { dodgeSpendsPreservedBlock: 1, burnOnDeathsDoorEntry: 4 },
          talentEffects: { burnOnDodgeBurning },
        }),
        { kind: "damage", damageType: "physical", amount: 5 },
        [],
        { canDodge: true },
      );
      expect(result.dodged).toBe(true);
      return result.state.enemyHealth;
    };
    expect(dodge(2, 0)).toBe(dodge(0, 0));
    expect(dodge(2, 1)).toBeLessThan(dodge(0, 1));
  });

  it("the Mask preserves a reserved critical hit and stops regeneration after its kill", () => {
    const initial = battle({
      enemyHealth: 1,
      ...playerHealth(10, 40),
      playerStatuses: { poison: 2 },
      flags: { nextHitCrit: true },
      trinketEffects: { plagueDoctorPoisonCleanse: 2, boneCharmHealOnKill: 3 },
      gearEffects: { healthPerTurn: 4 },
    });
    const texts: Parameters<typeof advanceToPlayerTurn>[1] = [];
    const result = advanceToPlayerTurn(initial, texts);
    expect(result.flags.nextHitCrit).toBe(true);
    expectCombatText(texts, damageText("enemy", "poison", 1));
    expectBattleState(result, { enemyHealth: 0, playerHealth: 13 });
    expect(initial.playerStatuses.poison).toBe(2);
  });

  it("a hit does not spend Forge awarded by its Stun", () => {
    const card = makeDamageCard("physical", 10);
    const result = playBattleCardResolved(
      battle({
        ...enemyHealth(30),
        hand: [card],
        talentEffects: { physicalStunChance: 100, forgeOnStun: 1, forgeOnStunChance: 100 },
      }),
      card.id,
      0,
    ).state;
    expectBattleState(result, { enemyCC: { stunSkipTurns: 1 }, playerStatuses: { forge: 1 } });
  });

  it("Phoenix and card attacks earn Emberforged only while reigniting Burn", () => {
    let state = battle({
      activeCompanion: companionLibrary.phoenix,
      gearEffects: { forgeOnBurnVsUnburnedChances: [100, 100] },
    });
    state = processCompanionTurnStart(state, []);
    expect(state.playerStatuses.forge).toBe(2);
    state = processCompanionTurnStart(state, []);
    const card = cardById.fireball!;
    state = playFromHand(state, card).state;
    expect(state.playerStatuses.forge).toBe(2);
    state = processCompanionTurnStart(setEnemyStatus(state, "burn", 0), []);
    expect(state.playerStatuses.forge).toBe(4);
  });

  it.each([false, true])(
    "pre-card Cinder Skin resolves before the card; Death's Door available=%s",
    (protectedHero) => {
      const card = cardById.fireball!;
      const result = playBattleCardResolved(
        battle({
          ...enemyHealth(9, 10),
          playerHealth: 1,
          deathsDoorUsed: !protectedHero,
          hand: [card],
          currentEnemy: { traits: [{ id: "cinder-skin", title: "Cinder Skin", description: "" }] },
          playerStatuses: { forge: 2 },
          flags: { pendingCinderSkinReaction: true },
        }),
        card.id,
        0,
      ).state;
      expect(result.playerHealth).toBe(protectedHero ? 1 : 0);
      expect(result.enemyHealth).toBe(protectedHero ? 7 : 9);
      expect(result.flags.pendingCinderSkinReaction).toBe(false);
    },
  );

  it("Desperate Guard and Last Resort see the damage crossing before Block-break healing", () => {
    const initial = battle({
      ...playerHealth(21, 40),
      playerStatuses: { block: 1 },
      gearEffects: { blockDepletedHeal: 2 },
      talentEffects: { healthThresholdBlockOnce: { threshold: 50, amount: 6 } },
    });
    const guarded = processEnemyDamageEffect(initial, { kind: "damage", damageType: "physical", amount: 3 }, []);
    expectBattleState(guarded, { playerStatuses: { block: 6 }, playerHealth: 21 });
    const cleansed = processEnemyDamageEffect(
      battle({
        ...playerHealth(11, 40),
        playerStatuses: { block: 1 },
        gearEffects: { blockDepletedHeal: 2 },
        talentEffects: { cleanseBelowHealthPercent: 25 },
      }),
      { kind: "damage", damageType: "burn", amount: 3 },
      [],
    );
    expectBattleState(cleansed, { playerHealth: 11, playerStatuses: { burn: 0 } });
  });

  it.each([0, 100])(
    "typed self-damage decays Armor only after positive mitigated damage (resistance %s)",
    (resistBurn) => {
      const card = makeEffectCard({ kind: "self-damage", damageType: "burn", amount: 1 });
      const result = playBattleCardResolved(
        battle({
          hand: [card],
          playerHealth: 30,
          playerStatuses: { poison: 1, armor: 1 },
          gearEffects: { resistBurn },
          talentEffects: { armorBreakBlock: 3 },
        }),
        card.id,
        0,
      ).state;
      expect(result.playerHealth).toBe(resistBurn ? 30 : 29);
      expect(result.playerStatuses.armor).toBe(resistBurn ? 1 : 0);
      expect(result.playerStatuses.block).toBe(resistBurn ? 0 : 3);
    },
  );

  it("Mending applies once to opening healing, including caps and healing reactions", () => {
    const modifiers = battle({ talentEffects: { healMultiplier: 1.1 }, gearEffects: { startHeal: 5 } });
    const start = (maxHealth: number) =>
      createBattleStartState({
        runDeck: [],
        currentEnemy: enemyById.skeleton!,
        playerHealth: 10,
        maxHealth,
        talentEffects: modifiers.talentEffects,
        gearEffects: modifiers.gearEffects,
        trinketIds: ["groves-favor"],
        rng: () => 0.99,
        appliesFightPacing: false,
      });
    expect(start(40).playerHealth).toBe(16);
    const capped = start(14);
    expect(capped.playerHealth).toBe(14);
    expect(capped.playerStatuses.thorns).toBeGreaterThan(0);
  });
});

it.each(["phoenix", "fox"] as const)(
  "Companion descriptions match their own damage scaling shows Gear, Bond, and conditional bonuses for %s",
  (id) => {
    const companion = companionLibrary[id];
    const state = battle({
      activeCompanion: companion,
      rng: () => 0.4,
      ...enemyHealth(20, 100),
      maxMana: 4,
      enemyCC: { freezeSkipTurns: 1 },
      gearEffects: { companionDamageBonus: 4 },
      talentEffects: {
        companionBondLevels: { ...defaultCompanionBondLevels, [id]: 1 },
        companionVsFrozenBonus: 2,
        companionDoubledVsLowHealth: true,
      },
    });
    const modifiers = getBattleCompanionDamageModifiers(state);
    const description = getCompanionDescriptionLines(companion, 1, modifiers);
    const expected = 16;
    expect(description[0]).toContain(`Deals ${expected} `);
    const texts: Parameters<typeof processCompanionTurnStart>[1] = [];
    processCompanionTurnStart(state, texts);
    expectCombatText(
      texts,
      damageText("enemy", id === "phoenix" ? "burn" : id === "fox" ? "stun" : "physical", expected),
    );
    const summon = makeTestCard({
      effects: [{ kind: "summon-companion", companionId: id }],
      descriptionLines: ["old", "Companion"],
    });
    expect(
      getEffectiveCardDescriptionLines(summon, {
        companionBondLevels: { [id]: 1 },
        companionDamageModifiers: modifiers,
      })[0],
    ).toBe(description[0]);
    expect(getCompanionDescriptionLines(companion)[0]).toContain("Deals 1 ");
  },
);
