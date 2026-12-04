import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { createBattleStartState } from "@/lib/battle/battle-setup";
import { resolvePlayerHit } from "@/lib/battle/hit-resolution";
import { resolveFollowUpHit } from "@/lib/battle/follow-up-hit-resolution";
import { computeCardDamageToEnemy } from "@/lib/battle/damage-calc";
import { computeTalentEffects, enemyBestiary } from "@/lib/game-data";
import { regressionBattle, dealDamage, incomingPhysical, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";

describe("Nature and Physical Talent reworks", () => {
  it("Rupture recognizes critical Physical counterattacks", () => {
    const state = patchBattleState({
      ...enemyHealth(100),
      enemyStatuses: { bleed: 3 },
      talentEffects: { physicalDetonatesBleed: true },
      rng: () => 0.01,
    });
    const next = resolveFollowUpHit(state, { source: "player-follow-up", damageType: "physical", amount: 4 }, []);
    expectBattleState(next, { enemyHealth: 89, enemyStatuses: { bleed: 0 } });
  });

  it("Sunder removes Armor using the Forge that powered the attack", () => {
    const card = makeDamageCard("physical", 10);
    const state = regressionBattle({
      hand: [card],
      enemyMitigation: { armor: 8 },
      playerStatuses: { forge: 3 },
      talentEffects: { physicalStripArmorByForge: true },
    });
    const next = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(next, { playerStatuses: { forge: 3 }, enemyMitigation: { armor: 5 } });
  });

  it("repeats a Nature card's effects once while paying and consuming once", () => {
    const card = makeDamageCard("nature", 2, { id: "nature-repeat", tags: ["nature"], cost: 1, consume: true });
    const state = regressionBattle({
      hand: [card],
      mana: 1,
      ...enemyHealth(100),
      talentEffects: { natureCardPlayTwiceChance: 100 },
    });

    const result = playBattleCardResolved(state, card.id, 0).state;

    expectBattleState(result, { enemyHealth: 96, mana: 0 });
    expect(result.exhausted).toHaveLength(1);
  });

  it("applies Nature reward riders from resolved packet damage before Health overkill capping", () => {
    const card = makeTestCard({ tags: ["nature"] });
    const state = regressionBattle({
      ...playerHealth(5, 30),
      ...enemyHealth(2, 30),
      talentEffects: {
        armorOnNatureDamageChance: 100,
        thornsOnNatureDamageChance: 100,
        healOnNatureDamageChance: 100,
        natureBleedChance: 100,
        naturePoisonChance: 100,
      },
    });
    const effect = cardEffect.damage("nature", 5);

    const result = resolvePlayerHit(state, { source: "card-attack", card, effect, resolvedDamage: 5 }, []);

    expect(result.enemyHealth).toBe(0);
    expect(result.playerStatuses).toMatchObject({ armor: 5, thorns: 5 });
    expect(result.playerHealth).toBe(10);
    expect(result.enemyStatuses).toMatchObject({ bleed: 0, poison: 0 });
  });

  it("does not run Nature riders for a zero-damage packet", () => {
    const state = patchBattleState({
      playerStatuses: { armor: 2, thorns: 3 },
      talentEffects: {
        armorOnNatureDamageChance: 100,
        thornsOnNatureDamageChance: 100,
        healOnNatureDamageChance: 100,
        natureBleedChance: 100,
        naturePoisonChance: 100,
      },
    });
    const card = makeTestCard({ tags: ["nature"] });
    const effect = cardEffect.damage("nature", 5);

    const result = resolvePlayerHit(state, { source: "card-attack", card, effect, resolvedDamage: 0 }, []);

    expect(result).toEqual(state);
  });

  it("uses half Block and half Armor for Physical damage", () => {
    const effect = { kind: "damage", damageType: "physical", amount: 4 } as const;
    const blockState = regressionBattle({
      playerStatuses: { block: 5 },
      talentEffects: computeTalentEffects({ physical: ["physical-shield-bash"] }),
    });
    const armorState = regressionBattle({
      playerStatuses: { armor: 5 },
      talentEffects: computeTalentEffects({ physical: ["physical-armored-fists"] }),
    });

    expect(computeCardDamageToEnemy(blockState, effect).modifiedDamage).toBe(7);
    expect(computeCardDamageToEnemy(armorState, effect).modifiedDamage).toBe(7);
  });

  it("does not recursively roll Lacerate from a derived Physical hit", () => {
    const state = patchBattleState({
      rng: () => 0,
      talentEffects: { ...computeTalentEffects({ physical: ["physical-lacerate"] }), physicalBleedChance: 100 },
    });

    const result = resolveFollowUpHit(state, { source: "talent-derived", damageType: "physical", amount: 5 }, []);

    expect(result.enemyStatuses.bleed).toBe(0);
  });

  it("requires a Critical positive Physical hit for Rupture", () => {
    const card = makeTestCard();
    const effect = cardEffect.damage("physical", 5);
    const talentEffects = computeTalentEffects({ physical: ["physical-hemorrhage"] });
    const bleeding = { bleed: 6 };

    const nonCritical = resolvePlayerHit(
      patchBattleState({ talentEffects, enemyStatuses: bleeding }),
      { source: "card-attack", card, effect, resolvedDamage: 5, critical: false },
      [],
    );
    const critical = resolvePlayerHit(
      patchBattleState({ talentEffects, enemyStatuses: bleeding }),
      { source: "card-attack", card, effect, resolvedDamage: 5, critical: true },
      [],
    );
    const blocked = resolvePlayerHit(
      patchBattleState({ talentEffects, enemyStatuses: bleeding }),
      { source: "card-attack", card, effect, resolvedDamage: 0, critical: true },
      [],
    );

    expect(nonCritical.enemyStatuses.bleed).toBe(6);
    expect(critical.enemyStatuses.bleed).toBe(0);
    expect(blocked.enemyStatuses.bleed).toBe(6);
  });

  it("arms Riposte for a Physical-only Crit and preserves it through other attempts", () => {
    let rolls = 0;
    const state = incomingPhysical({
      rng: () => (rolls++ === 0 ? 0.01 : 0.99),
      talentEffects: computeTalentEffects({ physical: ["physical-brute-force"] }),
      ...enemyHealth(100),
    });
    const dodged = applyEnemyAbility(state, makeDamageCard("physical", 8), []);
    const holy = dealDamage(dodged, makeDamageCard("holy", 2));
    const physical = dealDamage(holy, makeDamageCard("physical", 5));

    expect(dodged.flags.nextPhysicalCrit).toBe(true);
    expect(holy.flags.nextPhysicalCrit).toBe(true);
    expectBattleState(physical, { flags: { nextPhysicalCrit: false }, enemyHealth: 88 });
  });

  it("uses strict enemy and player Health cutoffs for Finish Him and Unrelenting", () => {
    const physical = { kind: "damage", damageType: "physical", amount: 4 } as const;
    const finish = computeTalentEffects({ physical: ["physical-finish-him"] });
    const unrelenting = computeTalentEffects({ physical: ["physical-unrelenting"] });

    expect(
      computeCardDamageToEnemy(patchBattleState({ ...enemyHealth(24, 100), talentEffects: finish }), physical)
        .modifiedDamage,
    ).toBe(8);
    expect(
      computeCardDamageToEnemy(patchBattleState({ ...enemyHealth(25, 100), talentEffects: finish }), physical)
        .modifiedDamage,
    ).toBe(4);
    expect(
      computeCardDamageToEnemy(patchBattleState({ ...playerHealth(19, 40), talentEffects: unrelenting }), physical)
        .modifiedDamage,
    ).toBe(6);
    expect(
      computeCardDamageToEnemy(patchBattleState({ ...playerHealth(20, 40), talentEffects: unrelenting }), physical)
        .modifiedDamage,
    ).toBe(4);
  });

  it("draws Ecosystem's Nature card before the ordinary opening hand", () => {
    const nature = makeTestCard({ id: "nature-start", tags: ["nature"] });
    const ordinary = makeTestCard({ id: "ordinary-start" });
    const state = createBattleStartState({
      runDeck: [ordinary, nature],
      currentEnemy: enemyBestiary[0]!,
      talentEffects: computeTalentEffects({ nature: ["nature-ecosystem"] }),
      rng: () => 0.99,
    });

    expect(state.hand.map((card) => card.id)).toEqual(["nature-start"]);
  });
});
