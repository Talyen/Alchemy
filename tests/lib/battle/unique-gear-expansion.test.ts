import { describe, expect, it } from "vitest";
import { battleSnapshot } from "@/lib/battle";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { inspectBattleCardOutcomes } from "@/lib/battle/card-damage-inspection";
import { computeCardDamageToEnemy } from "@/lib/battle/damage-calc";
import { tryDodgeEnemyAttackPacket } from "@/lib/battle/dodge";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { projectEnemyDotDamage } from "@/lib/battle/dot-resolve";
import { addGoldWithCombatText } from "@/lib/battle/player-rewards";
import { tickPlayerStatuses } from "@/lib/battle/status-ticks";
import { buildWishOptions } from "@/lib/battle/wish";
import {
  cardById,
  companionLibrary,
  enemyById,
  getOfferableCardPoolView,
  isCompanionSummonCard,
  type BattleCard,
  type DamageType,
} from "@/lib/game-data";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { inspectedDamage } from "../../fixtures/inspection";
import { makeEffect, makeTestCard, patchBattleState, seededRng, type BattleStatePatch } from "../../fixtures/battle";

function battle(patch: BattleStatePatch = {}) {
  return patchBattleState({
    enemyHealth: 200,
    enemyMaxHealth: 200,
    playerHealth: 100,
    playerMaxHealth: 100,
    currentEnemy: { ...enemyById.goblin, traits: [] },
    rng: () => 0.99,
    ...patch,
  });
}

function attack(damageType: DamageType, amount: number, card?: Partial<BattleCard>) {
  return makeTestCard({ cost: 0, effects: [makeEffect(damageType, amount)], ...card });
}

function play(state: ReturnType<typeof battle>, card: BattleCard, otherCards: BattleCard[] = []) {
  return playBattleCardResolved({ ...state, hand: [card, ...otherCards] }, card.id, 0);
}

describe("Unique Gear expansion", () => {
  it("Blood Channel reads Bleed again after the leading hit detonates it", () => {
    const strike = makeEffect("physical", 10);
    const state = battle({ enemyStatuses: { bleed: 20 }, gearEffects: { physicalDamageFromEnemyBleedPercent: 25 } });
    const card = attack("physical", 0, { effects: [{ ...strike, detonateAllBleed: true }, strike] });
    const result = play(state, card);
    expect(result.state.enemyHealth).toBe(155);
    expect(result.state.enemyStatuses.bleed).toBe(0);
  });

  it("Flashwick bypasses Block for the resolved Consume Burn and its Final Spark repeat", () => {
    const state = battle({
      mana: 1,
      gearEffects: { consumeBurnIgnoresBlock: 1, lastManaElementalRepeat: 1 },
      enemyMitigation: { block: 80 },
    });
    const card = attack("burn", 8, { consume: true, cost: 1 });
    const result = play(state, card).state;
    expect(result.enemyHealth).toBe(184);
    expect(result.enemyMitigation.block).toBe(80);
    const freeze = play(state, attack("freeze", 8, { consume: true })).state;
    expect(freeze.enemyHealth).toBe(200);
    expect(freeze.enemyMitigation.block).toBe(72);
  });

  it("Cold Kiln adds half of Blocked Freeze and can complete prepared Frostfire", () => {
    const state = battle({
      enemyStatuses: { burn: 40, freeze: 100 },
      enemyMitigation: { block: 80, armor: 25 },
      reactions: { naturalBurnDamage: 20 },
      gearEffects: { blockedFreezeBuildupAgainstBurning: 1 },
    });
    const card = attack("freeze", 35);
    const result = play(state, card);
    expect(result.state.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expect(result.state.enemyStatuses.burn).toBe(0);
    expect(result.state.enemyMitigation.armor).toBe(0);
    expect(result.combatTexts.filter((event) => event.kind === "notice" && event.signal === "reaction")).toMatchObject([
      { reactionId: "frostfire" },
    ]);

    const partialBlock = battle({
      enemyStatuses: { burn: 1 },
      enemyMitigation: { block: 5 },
      gearEffects: state.gearEffects,
    });
    expect(play(partialBlock, attack("freeze", 12)).state.enemyStatuses.freeze).toBe(10);
    const immune = { ...partialBlock, enemyCC: { ...partialBlock.enemyCC, cooldown: 1 } };
    expect(play(immune, attack("freeze", 12)).state.enemyStatuses.freeze).toBe(0);
    const dodged = { ...partialBlock, rng: () => 0.01 };
    expect(play(dodged, attack("freeze", 12)).state.enemyMitigation.block).toBe(5);
  });

  it("Breachcall only doubles damage spent on enemy Block, including an odd remainder", () => {
    const card = attack("physical", 10, { tags: ["archery"] });
    const state = battle({
      activeCompanion: companionLibrary.wolf,
      enemyMitigation: { block: 5 },
      gearEffects: { companionArcheryBlockDamageMultiplier: 2 },
    });
    expect(play(state, card).state).toMatchObject({ enemyHealth: 193, enemyMitigation: { block: 0 } });
    expect(play({ ...state, activeCompanion: null }, card).state.enemyHealth).toBe(195);
    const bypass = attack("physical", 10, {
      tags: ["archery"],
      effects: [makeEffect("physical", 10, { ignoreBlock: true })],
    });
    expect(play(state, bypass).state).toMatchObject({ enemyHealth: 190, enemyMitigation: { block: 5 } });
  });

  it("Shatterbell spends the same rounded half it adds on contact, even against Block", () => {
    const card = attack("stun", 6, { effects: [makeEffect("stun", 6), makeEffect("stun", 6)] });
    const state = battle({
      enemyStatuses: { freeze: 7 },
      enemyMitigation: { block: 30 },
      gearEffects: { stunSpendsFreezeBuildup: 1 },
    });
    expect(play(state, card).state).toMatchObject({ enemyStatuses: { freeze: 1 }, enemyMitigation: { block: 12 } });
    expect(play({ ...state, rng: () => 0.01 }, card).state.enemyStatuses.freeze).toBe(7);
  });

  it("keeps a Consume and the undiscovered choice in ordinary Wish and preserves Companion-only selection", () => {
    const undiscovered = getOfferableCardPoolView().find((card) => !card.consume)!;
    const state = () =>
      battle({
        discoveredCardIds: Object.keys(cardById).filter((id) => id !== undiscovered.id),
        talentEffects: { wishUndiscoveredCards: true },
        gearEffects: { wishGuaranteesConsume: 1 },
        rng: seededRng(12),
      });
    const ordinary = buildWishOptions(state(), undefined);
    expect(ordinary[0]?.id).toBe(undiscovered.id);
    expect(ordinary.some((card) => card.consume)).toBe(true);
    expect(ordinary.map((card) => card.id)).toEqual(buildWishOptions(state(), undefined).map((card) => card.id));
    const companion = buildWishOptions(state(), undefined, true);
    const baseline = state();
    baseline.gearEffects.wishGuaranteesConsume = 0;
    expect(companion).toEqual(buildWishOptions(baseline, undefined, true));
  });

  it.each([
    { mana: 0, maxMana: 3, expected: 5 },
    { mana: 1, maxMana: 3, expected: 6 },
    { mana: 3, maxMana: 3, expected: 8 },
    { mana: 7, maxMana: 3, expected: 10 },
  ])("Stillwater Bastion retains $expected Block with $mana Mana", ({ mana, maxMana, expected }) => {
    const state = battle({
      mana,
      maxMana,
      playerStatuses: { block: 10 },
      gearEffects: { blockProtectedPerUnspentMana: 2 },
    });
    expect(advanceToPlayerTurn(state).playerStatuses.block).toBe(expected);
    expect(advanceToPlayerTurn(state, [], { preserveBlock: true }).playerStatuses.block).toBe(10);
  });

  it("Stillwater takes the strongest retention and activates ordinary retention riders without a Block gain", () => {
    const state = battle({
      mana: 3,
      maxMana: 3,
      playerStatuses: { block: 20 },
      gearEffects: { blockProtectedPerUnspentMana: 2, fullManaBlockRetentionPercent: 70, thornsOnRetainedBlock: 2 },
      trinketEffects: { ironwoodBucklerThornsOnBlock: 4 },
    });
    expect(advanceToPlayerTurn(state).playerStatuses).toMatchObject({ block: 14, thorns: 2 });
    const kept = { ...state, flags: { ...state.flags, keepBlock: true } };
    expect(advanceToPlayerTurn(kept).playerStatuses).toMatchObject({ block: 20, thorns: 2 });
  });

  it("Last Word snapshots the playable hand before queued delivery and retains the bonus for repeats", () => {
    const card = attack("nature", 6, { tags: ["archery"] });
    const other = { ...card, id: "another-arrow" };
    const state = battle({
      pendingHandCards: [other],
      gearEffects: { lastArcheryDamagePercent: 50 },
      flags: { playNextCardTwice: true },
    });
    expect(inspectedDamage(inspectBattleCardOutcomes(card, { ...state, hand: [card] }).get("0"))).toBe(9);
    expect(play(state, card).state.enemyHealth).toBe(182);
    expect(play(state, card, [other]).state.enemyHealth).toBe(188);
  });

  it("Briarjack uses Armor remaining at retaliation and generates one Thorns hit", () => {
    const state = battle({
      playerStatuses: { armor: 6, thorns: 2 },
      gearEffects: { thornsDamageFromArmor: 1, armorOnThornsDamage: 2, poisonOnThornsDamage: 2 },
    });
    const result = applyEnemyAbility(state, attack("physical", 1), []);
    const baseline = battle({
      playerStatuses: state.playerStatuses,
      gearEffects: { ...state.gearEffects, thornsDamageFromArmor: 0 },
    });
    const ordinary = applyEnemyAbility(baseline, attack("physical", 1), []);
    expect(ordinary.enemyHealth - result.enemyHealth).toBe(3);
    expect(result.playerStatuses.thorns).toBe(0);
    expect(result.enemyStatuses.poison).toBe(ordinary.enemyStatuses.poison);
  });

  it("Hushweave only counts consumed cards and retains them in a serialized battle", () => {
    const consumedCard = Object.values(cardById).find((card) => card.consume)!;
    const ordinaryCard = Object.values(cardById).find((card) => isCompanionSummonCard(card) && !card.consume)!;
    const setup = { gearEffects: { dodgePerConsumedCard: 2 }, rng: () => 0.055 };
    const before = battle({ ...setup, exhausted: [ordinaryCard] });
    expect(tryDodgeEnemyAttackPacket(before, [], true)?.dodged).toBe(false);
    const after = battle({ ...setup, exhausted: [ordinaryCard, { ...consumedCard, uid: 2 }] });
    const resumed = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(after))));
    expect(resumed.exhausted.filter((card) => card.consume)).toHaveLength(1);
    expect(tryDodgeEnemyAttackPacket({ ...after, ...resumed }, [], true)?.dodged).toBe(true);
  });

  it("Kilnplate boosts Armor only for Physical damage while Forge remains", () => {
    const patch = { playerStatuses: { armor: 4, forge: 1 }, gearEffects: { physicalArmorWithForgePercent: 50 } };
    const state = battle(patch);
    const physical = attack("physical", 12);
    const withoutForge = battle({ ...patch, playerStatuses: { armor: 4 } });
    expect(
      applyEnemyAbility(state, physical, []).playerHealth - applyEnemyAbility(withoutForge, physical, []).playerHealth,
    ).toBe(2);
    const stun = attack("stun", 12);
    expect(applyEnemyAbility(state, stun, []).playerHealth).toBe(
      applyEnemyAbility(withoutForge, stun, []).playerHealth,
    );
  });

  it("Heartglass Plate evaluates Health again before later ticks and leaves direct hits alone", () => {
    const state = battle({
      playerStatuses: { armor: 8, burn: 6, poison: 6 },
      gearEffects: { statusArmorAtFullHealth: 1 },
    });
    expect(tickPlayerStatuses(state, []).playerHealth).toBe(92);
    const burn = attack("burn", 6);
    expect(applyEnemyAbility(state, burn, []).playerHealth).toBe(
      applyEnemyAbility({ ...state, gearEffects: battle().gearEffects }, burn, []).playerHealth,
    );
  });

  it("Blood Hunger checks Health and guaranteed Leech before the hit", () => {
    const gearEffects = { leechDamageBelowHalfHealthPercent: 25 };
    const card = attack("physical", 20, { effects: [makeEffect("physical", 20, { lifesteal: true })] });
    expect(play(battle({ gearEffects, playerHealth: 49 }), card).state.enemyHealth).toBe(175);
    expect(play(battle({ gearEffects, playerHealth: 50 }), card).state.enemyHealth).toBe(180);
    expect(
      play(battle({ gearEffects, playerHealth: 49, currentEnemy: { traits: enemyById.skeleton.traits } }), card).state
        .enemyHealth,
    ).toBe(180);
  });

  it("Blood Hunger includes Leech from Holy Talents and Bloodfire without folding in later chance rolls", () => {
    const state = battle({
      playerHealth: 40,
      gearEffects: { leechDamageBelowHalfHealthPercent: 25, burnBleedMirrorAndLeech: 1, natureLeechChance: 100 },
      talentEffects: { holyLifestealPercent: 50 },
      enemyStatuses: { burn: 4, bleed: 4 },
    });
    expect(play(state, attack("holy", 8)).state.enemyHealth).toBe(190);
    expect(play(state, attack("burn", 8)).state.enemyHealth).toBe(190);
    expect(play(state, attack("nature", 8)).state.enemyHealth).toBe(192);
  });

  it("Borrowed Time adds Mana for each actual Frozen skip, excluding Haste and Stun", () => {
    const state = battle({ enemyCC: { freezeSkipTurns: 2 }, gearEffects: { manaAfterFrozenEnemySkip: 1 } });
    const first = endPlayerTurn(state);
    expect(first.kind).toBe("skipped");
    expect(first.state.mana).toBe(state.maxMana + 1);
    expect(endPlayerTurn(first.state).state.mana).toBe(state.maxMana + 1);
    const stunned = battle({ gearEffects: state.gearEffects, enemyCC: { stunSkipTurns: 1 } });
    expect(endPlayerTurn(stunned).state.mana).toBe(state.maxMana);
    const hasted = battle({ gearEffects: state.gearEffects, enemyCC: state.enemyCC, playerStatuses: { haste: 1 } });
    expect(endPlayerTurn(hasted).state.mana).toBe(state.maxMana);
  });

  it("Venombriar adds to the attack rather than recurring Poison damage", () => {
    const state = battle({
      enemyStatuses: { poison: 4 },
      playerStatuses: { thorns: 20 },
      gearEffects: { poisonDamageFromThornsPercent: 25 },
    });
    const card = attack("poison", 10);
    const hit = play(state, card);
    expect(hit.state.enemyHealth).toBe(185);
    expect(hit.state.enemyStatuses.poison).toBe(19);
    expect(projectEnemyDotDamage(state, "poison")).toBe(4);
  });

  it("The Gilded Seal refreshes, survives Block and saves, and leaves an independent crit ready", () => {
    const state = battle({ gearEffects: { goldPreparesHolyCrit: 1 }, enemyMitigation: { block: 100 } });
    const armed = addGoldWithCombatText(addGoldWithCombatText(state, 1), 1);
    const card = attack("holy", 8);
    const absorbed = play(armed, card).state;
    expect(absorbed.flags.gildedSealReady).toBe(true);
    const resumed = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(absorbed))));
    expect(resumed.flags.gildedSealReady).toBe(true);
    const clear = { ...armed, enemyMitigation: state.enemyMitigation };
    const hit = computeCardDamageToEnemy(
      {
        ...clear,
        flags: { ...clear.flags, nextHitCrit: true },
        enemyMitigation: { ...clear.enemyMitigation, block: 0 },
      },
      makeEffect("holy", 8),
      card,
      undefined,
      "prepared-only",
    );
    expect(hit.critical).toBe(true);
    expect(hit.nextState.flags).toMatchObject({ nextHitCrit: true, gildedSealReady: false });
  });

  it("The Gilded Seal can be armed, spent, and rearmed by ordered effects in one Holy card", () => {
    const card = attack("holy", 0, {
      effects: [{ kind: "gain-gold", amount: 1 }, makeEffect("holy", 8), { kind: "gain-gold", amount: 1 }],
    });
    const state = battle({
      gearEffects: { goldPreparesHolyCrit: 1 },
      flags: { hawkEyeReady: true },
      talentEffects: { archeryCritOnCrowdControl: true },
    });
    const result = play(state, card);
    expect(result.state.enemyHealth).toBe(184);
    expect(result.state.flags).toMatchObject({ gildedSealReady: true, hawkEyeReady: true });
  });
});
