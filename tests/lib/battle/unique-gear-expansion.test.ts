import { describe, expect, it } from "vitest";
import { battleSnapshot } from "@/lib/battle";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { inspectBattleCardOutcomes } from "@/lib/battle/card-damage-inspection";
import { computeCardDamageToEnemy } from "@/lib/battle/damage-calc";
import { tryDodgeEnemyAttackPacket } from "@/lib/battle/dodge";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { detonateEnemyStatuses, projectEnemyDotDamage } from "@/lib/battle/dot-resolve";
import { addGoldWithCombatText } from "@/lib/battle/player-rewards";
import { tickPlayerStatuses } from "@/lib/battle/status-ticks";
import { applyWishEffect, buildWishOptions, chooseWishCard } from "@/lib/battle/wish";
import {
  cardById,
  companionLibrary,
  enemyById,
  getOfferableCardPoolView,
  isCompanionSummonCard,
  trinketById,
  type BattleCard,
  type DamageType,
} from "@/lib/game-data";
import { MAX_PLAYER_DODGE_CHANCE_PERCENT } from "@/lib/game-constants";
import { computeGearManifest, createEmptyGearLoadouts, equipGear, type GearSlot } from "@/lib/gear";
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

function equippedGear(items: ReadonlyArray<readonly [GearSlot, string]>) {
  const inventory = items.map(([, id]) => ({ instanceId: id, definitionId: id, affixes: [] }));
  const loadouts = items.reduce((equipped, [slot, id], index) => {
    const next = equipGear(equipped, "knight", slot, inventory[index]!, inventory);
    expect(next.knight[slot]).toBe(id);
    return next;
  }, createEmptyGearLoadouts());
  return computeGearManifest("knight", inventory, loadouts);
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

  it("Flashwick checks the element Astral Arrow actually rolls", () => {
    const card = cardById["astral-arrow"]!;
    const state = battle({ gearEffects: { consumeBurnIgnoresBlock: 1 }, enemyMitigation: { block: 10 } });
    const burn = play({ ...state, rng: () => 0.5 }, card).state;
    expect(burn).toMatchObject({ enemyHealth: 196, enemyMitigation: { block: 10 }, enemyStatuses: { burn: 4 } });
    const holy = play(state, card).state;
    expect(holy).toMatchObject({ enemyHealth: 200, enemyMitigation: { block: 6 }, enemyStatuses: { burn: 0 } });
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

  it("Breachcall combines with Piercing Shot after Block and leaves a Shatter hit unchanged", () => {
    const card = attack("physical", 10, { tags: ["archery"] });
    const setup = {
      activeCompanion: companionLibrary.wolf,
      enemyMitigation: { block: 5, armor: 5 },
      talentEffects: { archeryArmorRemoval: 1, archeryDamageBonus: 1 },
    };
    const ordinary = battle(setup);
    const breaching = battle({ ...setup, gearEffects: { companionArcheryBlockDamageMultiplier: 2 } });
    expect(play(ordinary, card).state.enemyHealth).toBe(198);
    expect(play(breaching, card).state.enemyHealth).toBe(196);
    const frozen = battle({ ...setup, enemyCC: { freezeSkipTurns: 1 }, reactions: { shatterDamage: 5 } });
    const baseline = play(frozen, card).state;
    const withBreachcall = play({ ...frozen, gearEffects: breaching.gearEffects }, card).state;
    expect(withBreachcall.enemyHealth).toBe(baseline.enemyHealth);
    expect(withBreachcall.enemyMitigation).toEqual(baseline.enemyMitigation);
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

  it("Briarjack reads Armor after the blow wears it down and before Briarplate restores it", () => {
    const state = battle({
      playerStatuses: { armor: 5, thorns: 2 },
      gearEffects: { thornsDamageFromArmor: 1, armorOnThornsDamage: 2 },
    });
    const result = applyEnemyAbility(state, attack("physical", 16), []);
    expect(result.enemyHealth).toBe(196);
    expect(result.playerStatuses).toMatchObject({ armor: 6, thorns: 0 });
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
    const piercing = attack("physical", 12, { effects: [makeEffect("physical", 12, { ignoreArmor: true })] });
    expect(applyEnemyAbility(state, piercing, []).playerHealth).toBe(
      applyEnemyAbility(withoutForge, piercing, []).playerHealth,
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

  it("Flashwick still spends Tolltaker on the next landed attack, even when it already bypasses Block", () => {
    const state = battle({
      enemyMitigation: { block: 100 },
      flags: { nextAttackBlockBypass: 4 },
      gearEffects: { consumeBurnIgnoresBlock: 1 },
    });
    const meteor = cardById.meteor!;
    const result = play(state, meteor).state;
    expect(result.enemyHealth).toBeLessThan(state.enemyHealth);
    expect(result.enemyMitigation.block).toBe(100);
    expect(result.flags.nextAttackBlockBypass).toBe(0);
    expect(play(result, attack("physical", 8)).state.enemyHealth).toBe(result.enemyHealth);
  });

  it("Last Word's inspection counts every other Archery card, including when inspecting from outside the hand", () => {
    const arrow = attack("physical", 8, { tags: ["archery"] });
    const other = { ...arrow, uid: 17 };
    const state = battle({ gearEffects: { lastArcheryDamagePercent: 50 } });
    expect(inspectedDamage(inspectBattleCardOutcomes(arrow, state).get("0"))).toBe(12);
    expect(inspectedDamage(inspectBattleCardOutcomes(arrow, { ...state, hand: [other] }).get("0"))).toBe(8);
    expect(inspectedDamage(inspectBattleCardOutcomes(other, { ...state, hand: [other] }).get("0"))).toBe(12);
  });

  it("overflow Mana doesn't make Deepwell lose to Stillwater on a larger Block pool", () => {
    const state = battle({
      maxMana: 3,
      mana: 4,
      playerStatuses: { block: 30 },
      gearEffects: { blockProtectedPerUnspentMana: 2, fullManaBlockRetentionPercent: 70 },
    });
    expect(advanceToPlayerTurn(state).playerStatuses.block).toBe(21);
  });

  it("Book of Offerings inserts into ordinary Wish choices without replacing the extra choice from Oracle's Mirror", () => {
    const card = cardById["wishing-potion"]!;
    let baseline: BattleCard[] = [];
    let seed = 0;
    for (; seed < 100; seed += 1) {
      baseline = buildWishOptions(battle({ rng: seededRng(seed), trinketEffects: { extraCardWishChoices: 1 } }), card);
      if (baseline.length > 1 && baseline.every((candidate) => !candidate.consume)) break;
    }
    expect(seed).toBeLessThan(100);
    const state = battle({
      rng: seededRng(seed),
      trinketEffects: { extraCardWishChoices: 1 },
      gearEffects: { wishGuaranteesConsume: 1 },
    });
    const withBook = applyWishEffect(state, card, 1, []).wishOptions!;
    expect(withBook).toHaveLength(baseline.length);
    expect(withBook.at(-1)?.id).toBe(baseline.at(-1)?.id);
    expect(withBook.slice(0, -1).some((candidate) => candidate.consume)).toBe(true);
  });
  it.each([
    { element: "freeze", roll: 0.25, health: 200, block: 96 },
    { element: "burn", roll: 0.55, health: 196, block: 100 },
    { element: "holy", roll: 0.85, health: 200, block: 96 },
  ])("Flashwick follows Astral Arrow's actual $element roll", ({ roll, health, block }) => {
    const state = battle({
      enemyMitigation: { block: 100 },
      gearEffects: { consumeBurnIgnoresBlock: 1 },
      rng: () => roll,
    });
    expect(play(state, cardById["astral-arrow"]!).state).toMatchObject({
      enemyHealth: health,
      enemyMitigation: { block },
    });
  });

  it("Cold Kiln uses post-resistance damage and can cross the Freeze threshold once against the Frostwarden", () => {
    const state = battle({
      currentEnemy: enemyById.frostwarden,
      enemyMitigation: { block: 100 },
      enemyStatuses: { burn: 40, freeze: 90 },
      reactions: { naturalBurnDamage: 25 },
      gearEffects: { blockedFreezeBuildupAgainstBurning: 1 },
    });
    const partial = play(state, attack("freeze", 36));
    expect(partial.state).toMatchObject({
      enemyHealth: 200,
      enemyMitigation: { block: 82 },
      enemyStatuses: { freeze: 99 },
    });
    const frozen = play(partial.state, attack("freeze", 4));
    const payoffs = frozen.combatTexts.flatMap((event) =>
      event.kind === "notice" && event.signal === "reaction" ? [event.reactionId] : [],
    );
    expect(payoffs).toEqual(["frostfire"]);
    expect(frozen.state.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expect(frozen.state.enemyStatuses.freeze).toBe(0);
  });

  it("Book of Offerings applies to both Wishing Potion offers with the discounted real cost and one Consume", () => {
    const potion = { ...cardById["wishing-potion"]!, cost: 2, uid: 10 };
    const state = battle({
      mana: 2,
      maxMana: 3,
      encounterBenefits: ["fleeting"],
      gearEffects: { wishGuaranteesConsume: 1 },
      talentEffects: { wishCardRefundsMana: true },
      rng: seededRng(27),
    });
    const result = play(state, potion).state;
    expect(result.mana).toBe(2);
    expect(result.exhausted.map((card) => card.uid)).toEqual([potion.uid]);
    expect(result.wishOptions?.some((candidate) => candidate.consume)).toBe(true);
    expect(result.wishQueue).toHaveLength(1);
    const chosen = result.wishOptions!.find((card) => card.consume)!;
    const second = chooseWishCard(result, chosen.id);
    expect(second.hand.some((card) => card.id === chosen.id)).toBe(true);
    expect(second.wishOptions?.some((candidate) => candidate.consume)).toBe(true);
  });

  it("counts a repeated Consume only once for Hushweave and stops its chance at the existing Dodge cap", () => {
    const card = { ...cardById.meteor!, uid: 10 };
    const state = battle({ gearEffects: { dodgePerConsumedCard: 2 }, flags: { playNextCardTwice: true } });
    const played = play(state, card).state;
    expect(played.exhausted.map((consumed) => consumed.uid)).toEqual([card.uid]);
    const exhaust = Array.from({ length: 45 }, (_, uid) => ({ ...card, uid }));
    const capped = MAX_PLAYER_DODGE_CHANCE_PERCENT / 100;
    const atCap = { ...played, exhausted: exhaust, rng: () => capped };
    expect(tryDodgeEnemyAttackPacket(atCap, [], true).dodged).toBe(false);
    expect(tryDodgeEnemyAttackPacket({ ...atCap, rng: () => capped - 0.001 }, [], true).dodged).toBe(true);
  });

  it("Heartglass and the Armor talents use the stronger protection for each status tick", () => {
    const state = battle({
      playerStatuses: { armor: 12, burn: 12, bleed: 12 },
      gearEffects: { statusArmorAtFullHealth: 1 },
      talentEffects: { armorMitigatesBurn: true, armorMitigatesBleed: true },
    });
    const result = tickPlayerStatuses(state, []);
    // Heartglass absorbs six Burn. Armor loses one point after that tick, so Thick Hide absorbs eleven Bleed.
    expect(result.playerHealth).toBe(93);
    const onlyBleed = { ...state, playerStatuses: { ...state.playerStatuses, burn: 0 } };
    expect(tickPlayerStatuses(onlyBleed, []).playerHealth).toBe(100);
  });

  it("Blood Hunger can fill Health and trigger Sanguine Overflow once before the next hit checks Health", () => {
    const strike = makeEffect("physical", 56, { lifesteal: true });
    const state = battle({
      mana: 0,
      playerHealth: 40,
      gearEffects: { leechDamageBelowHalfHealthPercent: 25 },
      talentEffects: { manaOnLeechToFull: 1 },
    });
    const card = attack("physical", 0, { effects: [strike, strike] });
    const result = play(state, card).state;
    expect(result).toMatchObject({ enemyHealth: 74, playerHealth: 100, mana: 1 });
  });

  it("Borrowed Time follows Pocketwatch's two Frozen skips across resume, and stops when a tick ends the battle", () => {
    const state = battle({
      gearEffects: { manaAfterFrozenEnemySkip: 1 },
      trinketEffects: trinketById["frozen-pocketwatch"].effects,
      enemyStatuses: { freeze: 100 },
    });
    const frozen = play(state, attack("freeze", 20)).state;
    expect(frozen.enemyCC.freezeSkipTurns).toBe(2);
    const first = endPlayerTurn(frozen).state;
    const save = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(first))));
    const second = endPlayerTurn({ ...save, rng: state.rng }).state;
    expect(first.mana).toBe(first.maxMana + 1);
    expect(second.mana).toBe(second.maxMana + 1);
    expect(second.enemyCC.freezeSkipTurns).toBe(0);
    const lastMana = 1;
    const doomed = {
      ...frozen,
      mana: lastMana,
      enemyHealth: 1,
      enemyStatuses: { ...frozen.enemyStatuses, poison: 10 },
    };
    const defeated = endPlayerTurn(doomed).state;
    expect(defeated.enemyHealth).toBe(0);
    expect(defeated.mana).toBe(lastMana);
  });

  it("Venombriar updates Poison buildup and Caustic, then the ordinary remaining-tick projection matches damage", () => {
    const state = battle({
      playerStatuses: { thorns: 20 },
      enemyMitigation: { armor: 30 },
      gearEffects: { poisonDamageFromThornsPercent: 25 },
      talentEffects: { poisonStripArmorByDamage: true },
    });
    const hit = play(state, attack("poison", 7)).state;
    expect(hit.enemyStatuses.poison).toBe(12);
    expect(hit.enemyMitigation.armor).toBe(17);
    const forecast = projectEnemyDotDamage(hit, "poison", "remaining-ticks");
    const detonation = detonateEnemyStatuses(hit, ["poison"], [], "remaining-ticks");
    expect(hit.enemyHealth - detonation.enemyHealth).toBe(forecast);
    expect(detonation.enemyStatuses.poison).toBe(0);
  });

  it("Tithe arms the Gilded Seal after its own hit, and Dodge preserves the armed charge", () => {
    const state = battle({ gearEffects: { goldPreparesHolyCrit: 1 } });
    const tithe = cardById.tithe!;
    const first = play(state, tithe).state;
    expect(first.enemyHealth).toBe(state.enemyHealth - 2);
    expect(first.gold).toBe(state.gold + 1);
    expect(first.flags.gildedSealReady).toBe(true);
    const holy = attack("holy", 4);
    const dodged = play({ ...first, rng: () => 0 }, holy).state;
    expect(dodged.enemyHealth).toBe(first.enemyHealth);
    expect(dodged.flags.gildedSealReady).toBe(true);
    const landed = play({ ...dodged, rng: state.rng }, holy).state;
    expect(landed.enemyHealth).toBe(first.enemyHealth - 8);
    expect(landed.flags.gildedSealReady).toBe(false);
  });

  it("Cold Kiln can activate Quench Tongs through full Block, or complete prepared Frostfire once", () => {
    const gearEffects = equippedGear([["main-hand", "cold-kiln"]]);
    const quench = trinketById["quench-tongs"].effects;
    const state = battle({
      enemyMitigation: { block: 100, armor: 30 },
      enemyStatuses: { burn: 40, freeze: 99 },
      gearEffects,
    });
    const card = cardById.frostbolt!;
    const unprepared = play(state, card);
    const quenched = play({ ...state, trinketEffects: { ...state.trinketEffects, ...quench } }, card);
    expect(quenched.state.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expect(quenched.state.enemyStatuses.burn).toBe(20);
    expect(quenched.state.enemyHealth).toBe(unprepared.state.enemyHealth - 40);
    expect(quenched.state.reactions.naturalBurnDamage).toBe(0);

    const prepared = { ...state, reactions: { ...state.reactions, naturalBurnDamage: 25 } };
    const native = play(prepared, card);
    const withTongs = play({ ...prepared, trinketEffects: { ...state.trinketEffects, ...quench } }, card);
    expect(withTongs.state.enemyHealth).toBe(native.state.enemyHealth);
    expect(withTongs.state.enemyMitigation.armor).toBe(0);
    expect(withTongs.state.enemyStatuses.burn).toBe(0);
    expect(
      withTongs.combatTexts.filter((event) => event.kind === "notice" && event.signal === "reaction"),
    ).toMatchObject([{ reactionId: "frostfire" }]);
  });

  it("wears both Topaz Ring Uniques and carries one rearmed Gilded Seal charge through resume", () => {
    const gearEffects = equippedGear([
      ["left-accessory", "golden-verdict"],
      ["right-accessory", "the-gilded-seal"],
    ]);
    const state = addGoldWithCombatText(battle({ gearEffects, enemyStatuses: { stun: 90 } }), 1);
    const result = play(state, cardById.tithe!).state;
    expect(result.enemyCC.stunSkipTurns).toBeGreaterThan(0);
    expect(result.gold).toBe(state.gold + 2);
    expect(result.flags.gildedSealReady).toBe(true);

    const resumed = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(result))));
    const holy = attack("holy", 4);
    const next = play({ ...resumed, rng: state.rng }, holy).state;
    expect(result.enemyHealth - next.enemyHealth).toBe((4 + gearEffects.flatHolyDamage) * 2);
    expect(next.flags.gildedSealReady).toBe(false);
    expect(next.gold).toBe(result.gold);
  });

  it("combines Breachcall, Last Word and Packhunter's Fletching on the last Archery card with a Companion", () => {
    const gearEffects = equippedGear([
      ["main-hand", "breachcall"],
      ["off-hand", "last-word"],
    ]);
    const state = battle({ gearEffects, activeCompanion: companionLibrary.wolf, enemyMitigation: { block: 9 } });
    const card = cardById["lightning-arrow"]!;
    const expectedPower = inspectedDamage(inspectBattleCardOutcomes(card, { ...state, hand: [card] }).get("0"));
    expect(typeof expectedPower).toBe("number");
    const resolved = play(state, card).state;
    expect(resolved.enemyMitigation.block).toBe(0);
    expect(state.enemyHealth - resolved.enemyHealth).toBe(Number(expectedPower) - 5);

    const fletching = trinketById["packhunters-fletching"].effects;
    const equipped = { ...state, trinketEffects: { ...state.trinketEffects, ...fletching } };
    const equippedPower = inspectedDamage(inspectBattleCardOutcomes(card, { ...equipped, hand: [card] }).get("0"));
    expect(equippedPower).toBeGreaterThan(Number(expectedPower));
    expect(state.enemyHealth - play(equipped, card).state.enemyHealth).toBe(Number(equippedPower) - 5);
  });
});
