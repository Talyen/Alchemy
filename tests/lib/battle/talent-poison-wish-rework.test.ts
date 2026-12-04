import { describe, expect, it } from "vitest";
import { computeCardDamageToEnemy } from "@/lib/battle/damage-calc";
import { applyDamageStatuses } from "@/lib/battle/damage-status-riders";
import { detonateEnemyStatuses } from "@/lib/battle/dot-resolve";
import { tryPoisonStunProc } from "@/lib/battle/follow-up-hit-resolution";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { applyWishEffect } from "@/lib/battle/wish";
import { computeTalentEffects, type BattleCardEffect } from "@/lib/game-data";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import {
  withBattleState,
  regressionBattle,
  makeEffect,
  makeTestCard,
  patchBattleState,
  dealDamage,
} from "../../fixtures/battle";
import { playFromHand } from "../../fixtures/play-from-hand";
import { enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";

function playCard(state: ReturnType<typeof patchBattleState>, card: ReturnType<typeof makeTestCard>) {
  return playFromHand(state, card).state;
}

describe("Poison, Stun, and Wish Talent reworks", () => {
  it("adds Corrosive damage to player and Companion packets starting at five Poison", () => {
    const state = regressionBattle({
      enemyStatuses: { poison: 5 },
      talentEffects: computeTalentEffects({ poison: ["poison-physical-bonus"] }),
    });
    const effect = makeEffect("physical", 5) as Extract<BattleCardEffect, { kind: "damage" }>;

    expect(
      computeCardDamageToEnemy(withBattleState(state, { enemyStatuses: { poison: 4 } }), effect).modifiedDamage,
    ).toBe(5);
    expect(computeCardDamageToEnemy(state, effect).modifiedDamage).toBe(6);
    expect(
      computeCardDamageToEnemy(state, effect, undefined, {
        origin: "companion",
        manaAtStart: state.mana,
      }).modifiedDamage,
    ).toBe(6);
    expect(
      computeCardDamageToEnemy(withBattleState(state, { enemyMitigation: { block: 6 } }), effect).modifiedDamage,
    ).toBe(0);
  });

  it("rechecks Corrosive after a hit raises Poison to the threshold", () => {
    const card = makeEffectCard(makeEffect("poison", 1), makeEffect("physical", 1));
    const state = regressionBattle({
      ...enemyHealth(30),
      enemyStatuses: { poison: 4 },
      talentEffects: computeTalentEffects({ poison: ["poison-physical-bonus"] }),
    });
    const next = playCard(state, card);
    expectBattleState(next, { enemyStatuses: { poison: 5 }, enemyHealth: 27 });
  });

  it("applies Corrosive and Shatter to resource-based attack damage", () => {
    const state = regressionBattle({
      playerStatuses: { forge: 3, block: 3, armor: 3 },
      enemyStatuses: { poison: 5 },
      enemyCC: { freezeSkipTurns: 1 },
      talentEffects: { poisonDamageBonusVsPoisoned: 1, freezeDamageBonusVsFrozen: 1 },
    });
    expect(computeCardDamageToEnemy(state, cardEffect.damage("holy", 0, { equalToBlock: true })).modifiedDamage).toBe(
      5,
    );
  });

  it("makes Caustic remove resolved Poison damage from Armor on hits, ticks, and detonations", () => {
    const talentEffects = computeTalentEffects({ poison: ["poison-strip-armor"] });
    const direct = applyDamageStatuses(
      patchBattleState({ enemyMitigation: { armor: 10 }, talentEffects }),
      makeEffect("poison", 4) as Extract<BattleCardEffect, { kind: "damage" }>,
      4,
      [],
    );
    expect(direct.enemyMitigation.armor).toBe(6);

    const ticked = tickEnemyStatuses(
      regressionBattle({ enemyStatuses: { poison: 4 }, enemyMitigation: { armor: 10 }, talentEffects }),
      [],
    );
    expect(ticked.enemyMitigation.armor).toBe(5);

    const detonated = detonateEnemyStatuses(
      patchBattleState({
        enemyStatuses: { poison: 4 },
        enemyMitigation: { armor: 10 },
        talentEffects,
      }),
      ["poison"],
      [],
    );
    expect(detonated.enemyMitigation.armor).toBe(5);

    expect(
      applyDamageStatuses(
        patchBattleState({ enemyMitigation: { armor: 2 }, talentEffects }),
        makeEffect("poison", 0) as Extract<BattleCardEffect, { kind: "damage" }>,
        0,
        [],
      ).enemyMitigation.armor,
    ).toBe(2);
  });

  it("lets Paralytic Venom Stun from direct Poison, ticks, and detonations", () => {
    const talentEffects = { ...computeTalentEffects({ poison: ["poison-stun-chance"] }), poisonStunChance: 100 };
    const poisonCard = makeDamageCard("poison", 4);
    const direct = dealDamage(regressionBattle({ ...enemyHealth(100), talentEffects }), poisonCard);
    expect(direct.enemyStatuses.stun).toBe(4);

    const ticked = tickEnemyStatuses(regressionBattle({ enemyStatuses: { poison: 4 }, talentEffects }), []);
    expect(ticked.enemyStatuses.stun).toBe(4);

    const detonated = detonateEnemyStatuses(
      regressionBattle({ enemyStatuses: { poison: 4 }, talentEffects }),
      ["poison"],
      [],
      "next-tick",
      tryPoisonStunProc,
    );
    expect(detonated.enemyStatuses.stun).toBe(4);
  });

  it.each([
    ["poison", "poisonCardPlayTwiceChance", "poison-first-free"],
    ["stun", "stunCardPlayTwiceChance", "stun-damage-1"],
  ] as const)("repeats %s cards once without a second payment", (_keyword, field, talentId) => {
    const card = makeEffectCard(makeEffect(_keyword, 4));
    const state = regressionBattle({
      mana: 10,
      ...enemyHealth(100),
      talentEffects: { ...computeTalentEffects({ [_keyword]: [talentId] }), [field]: 100 },
    });
    const next = playCard(state, card);

    expect(next.mana).toBe(9);
    expect(next.deck).toEqual([card]);
    expect(next.discard).toEqual([]);
    expect(next.enemyStatuses[_keyword]).toBe(8);
  });

  it("repeats the whole Wish card and caps mixed repeat chances at one extra play", () => {
    const wishCard = makeEffectCard(cardEffect.wish(1), cardEffect.gainGold(2));
    const repeatedWish = playCard(
      regressionBattle({ mana: 10, talentEffects: { wishCardPlayTwiceChance: 100 } }),
      wishCard,
    );
    expectBattleState(repeatedWish, { mana: 9, gold: 4 });
    expect(repeatedWish.wishOptions).toHaveLength(3);
    expect(repeatedWish.wishQueue).toHaveLength(1);

    const mixed = playCard(
      regressionBattle({
        mana: 10,
        talentEffects: {
          poisonCardPlayTwiceChance: 100,
          stunCardPlayTwiceChance: 100,
          wishCardPlayTwiceChance: 100,
        },
      }),
      makeTestCard({ tags: ["poison", "stun", "wish"], effects: [cardEffect.gainGold(1)] }),
    );
    expectBattleState(mixed, { gold: 2, mana: 9 });
  });

  it("makes Insight roll per Wish and leaves Gear draws independent", () => {
    const drawn = makeTestCard({ id: "drawn" });
    const failed = applyWishEffect(
      regressionBattle({ deck: [drawn], talentEffects: { wishDrawChance: 10 } }),
      makeTestCard({ id: "wish" }),
      1,
      [],
    );
    expect(failed.hand).toHaveLength(0);

    const succeeded = applyWishEffect(
      regressionBattle({ deck: [drawn], talentEffects: { wishDrawChance: 100 } }),
      makeTestCard({ id: "wish" }),
      1,
      [],
    );
    expect(succeeded.hand.map((card) => card.id)).toEqual(["drawn"]);
  });
});
