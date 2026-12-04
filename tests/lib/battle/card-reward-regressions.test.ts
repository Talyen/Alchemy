import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { cardById, companionLibrary } from "@/lib/game-data";
import { regressionBattle, dealDamage, incomingPhysical, patchBattleState } from "../../fixtures/battle";
import { sequenceRng } from "../../fixtures/rng";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, manaPool, playerHealth } from "../../fixtures/battle-resources";

describe("card reward interactions", () => {
  it("Whistle makes an automatically summoned Companion act immediately", () => {
    const summon = makeEffectCard({ kind: "summon-companion", companionId: "mana-moth" });
    const result = applyEnemyAbility(
      incomingPhysical({
        rng: sequenceRng(0.01, 0.01),
        deck: [summon],
        ...manaPool(3),
        gearEffects: { dodgeDrawAndPlay: 1 },
        talentEffects: { companionActsOnCard: true },
      }),
      makeDamageCard("physical", 8),
      [],
    );
    expect(result.activeCompanion).toEqual(companionLibrary["mana-moth"]);
    expect(result.mana).toBe(4);
  });

  it("Mortar and Pestle deals Poison for an automatically used Potion", () => {
    const result = applyEnemyAbility(
      incomingPhysical({
        rng: sequenceRng(0.01, 0.01),
        deck: [cardById["health-potion"]!],
        gearEffects: { dodgeDrawAndPlay: 1 },
        trinketEffects: { mortarPestlePoisonOnPotionUse: 1 },
      }),
      makeDamageCard("physical", 8),
      [],
    );
    expectBattleState(result, { enemyHealth: 99, enemyStatuses: { poison: 1 } });
    expect(result.exhausted.map((card) => card.id)).toEqual(["health-potion"]);
  });

  it("Blessed Leech receives Deep Siphon alongside its other healing bonuses", () => {
    const state = regressionBattle({
      ...playerHealth(10, 100),
      ...enemyHealth(100),
      talentEffects: { holyLifestealPercent: 10, leechHealingBonus: 1 },
      gearEffects: { leechHealBonusPercent: 50 },
    });
    const result = dealDamage(state, makeDamageCard("holy", 20));
    expect(result.playerHealth).toBe(14);
  });

  it.each(["talent", "encounter"] as const)(
    "preserves Divine Favor when %s already makes the Holy card free",
    (source) => {
      const card = makeDamageCard("holy", 2, { cost: 1, consume: true, tags: ["burn"] });
      const state = patchBattleState({
        hand: [card],
        mana: 0,
        flags: { nextHolyCardFree: true },
        talentEffects: { firstBurnCardFree: source === "talent" },
        encounterBenefits: source === "encounter" ? ["fleeting"] : [],
      });
      const result = playBattleCardResolved(state, card.id, 0).state;
      expect(result.exhausted).toHaveLength(1);
      expect(result.flags.nextHolyCardFree).toBe(true);
      const second = { ...card, uid: result.nextCardUid };
      const next = playBattleCardResolved({ ...result, hand: [second], encounterBenefits: [] }, second.id, 0).state;
      expect(next.exhausted).toHaveLength(2);
      expect(next.flags.nextHolyCardFree).toBe(false);
    },
  );
});
