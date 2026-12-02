import { describe, expect, it } from "vitest";
import { drawOpeningHand } from "@/lib/battle/battle-setup";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { tryDodgeEnemyAttackPacket } from "@/lib/battle/dodge";
import { applyEmergencyWish } from "@/lib/battle/wish";
import { cardById, companionLibrary, type BattleCard } from "@/lib/game-data";
import { computeTrinketManifest } from "@/lib/trinkets";
import { makeTestCard, patchBattleState, type BattleStatePatch } from "../../fixtures/battle";

function battle(trinketIds: string[], patch: BattleStatePatch = {}) {
  return patchBattleState({
    playerHealth: 20,
    playerMaxHealth: 40,
    enemyHealth: 50,
    enemyMaxHealth: 50,
    rng: () => 0.99,
    trinketEffects: computeTrinketManifest(trinketIds),
    ...patch,
  });
}

function play(card: string | BattleCard, trinketIds: string[], patch: BattleStatePatch = {}) {
  const played = typeof card === "string" ? cardById[card]! : card;
  const state = battle(trinketIds, { ...patch, hand: [played] });
  return playBattleCardResolved(state, played.id, 0).state;
}

describe("approved Trinket effects", () => {
  it("checks current Mana when the enemy attacks", () => {
    const state = battle(["dancers-slipper"], { mana: 1, rng: () => 0.1 });
    expect(tryDodgeEnemyAttackPacket(state, [], true).dodged).toBe(true);
    expect(tryDodgeEnemyAttackPacket({ ...state, mana: 0 }, [], true).dodged).toBe(false);
  });

  it("adds to card Armor with Forge and to Archery damage with a Companion", () => {
    expect(play("plate-mail", ["rivet-punch"], { playerStatuses: { forge: 1 } }).playerStatuses.armor).toBe(3);
    expect(play("plate-mail", ["rivet-punch"]).playerStatuses.armor).toBe(2);
    const arrow = makeTestCard({ tags: ["archery"], effects: [{ kind: "damage", damageType: "physical", amount: 3 }] });
    expect(play(arrow, ["packhunters-fletching"], { activeCompanion: companionLibrary.hedgehog }).enemyHealth).toBe(46);
    expect(play(arrow, ["packhunters-fletching"]).enemyHealth).toBe(47);
  });

  it("detonates pending Burn when Freeze actually triggers", () => {
    const trinkets = ["quench-tongs"];
    const warmed = play("frostbolt", trinkets, { enemyStatuses: { burn: 4 } });
    expect(warmed.enemyCC.freezeSkipTurns).toBe(0);
    expect(warmed.enemyStatuses.burn).toBe(4);
    const frozen = play("frostbolt", trinkets, { enemyStatuses: { burn: 4, freeze: 50 } });
    const withoutTongs = play("frostbolt", [], { enemyStatuses: { burn: 4, freeze: 50 } });
    expect(frozen.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expect(frozen.enemyStatuses.burn).toBe(0);
    expect(frozen.enemyHealth).toBe(withoutTongs.enemyHealth - 4);
  });

  it("adds Bleed after a Health cost and never pays it again on the follow-up Poison hit", () => {
    const trinkets = ["bloodglass-lancet", "barbed-fang"];
    const paid = play("blood-offering", trinkets, { deck: [cardById.slash!] });
    expect(paid.playerHealth).toBe(19);
    expect(paid.enemyStatuses.bleed).toBe(1);
    const poison = makeTestCard({ effects: [{ kind: "damage", damageType: "poison", amount: 2 }] });
    const bleeding = play(poison, trinkets, { enemyStatuses: { bleed: paid.enemyStatuses.bleed } });
    const fresh = play(poison, trinkets);
    expect(bleeding.enemyHealth).toBe(fresh.enemyHealth);
    expect(bleeding.enemyStatuses.poison).toBe(fresh.enemyStatuses.poison + 1);
    expect(bleeding.enemyStatuses.bleed).toBe(1);
    expect(play("blood-offering", trinkets, { playerHealth: 1 }).enemyStatuses.bleed).toBe(0);
  });

  it("combines extra card healing with a Potion cleanse only when Health is restored", () => {
    const trinkets = ["purifying-salts", "menders-bobbin"];
    const patch = { playerStatuses: { poison: 2 } };
    const healed = play("health-potion", trinkets, patch);
    expect(healed.playerHealth).toBe(29);
    expect(healed.playerStatuses.poison).toBe(0);
    expect(play("health-potion", trinkets, { ...patch, playerHealth: 40 }).playerStatuses.poison).toBe(2);
    const nonPotion = play("heal", trinkets, patch);
    expect(nonPotion.playerHealth).toBe(25);
    expect(nonPotion.playerStatuses.poison).toBe(2);
    expect(play("soothing-balm", trinkets).flags.balmHealing).toBe(4);
  });

  it("widens each card Wish offer while keeping the emergency offer and number of picks intact", () => {
    const trinkets = ["oracles-mirror"];
    const offered = play("wishing-potion", trinkets, { encounterBenefits: ["wishful"] });
    expect(offered.wishOptions).toHaveLength(5);
    expect(offered.wishQueue.map((options) => options.length)).toEqual([4]);
    expect(applyEmergencyWish(battle(trinkets)).wishOptions).toHaveLength(3);
  });

  it("adds summon Armor alongside existing Block", () => {
    const card = makeTestCard({ effects: [{ kind: "summon-companion", companionId: "hedgehog" }] });
    const summoned = play(card, ["handlers-glove"], { gearEffects: { blockOnCompanionSummon: 3 } });
    expect(summoned.activeCompanion?.id).toBe("hedgehog");
    expect(summoned.playerStatuses).toMatchObject({ armor: 2, block: 3 });
    const next = play("slash", ["handlers-glove"], { activeCompanion: summoned.activeCompanion });
    expect(next.playerStatuses.armor).toBe(0);
  });

  it("moves the nearest Block card into the ordinary opening draw and preserves the other cards", () => {
    const block = cardById.block!;
    const slash = cardById.slash!;
    const deck = [block, slash, slash, slash, slash, slash];
    const state = battle(["guards-pennant"], { deck });
    const opening = drawOpeningHand(state);
    expect(opening.hand.map(({ id }) => id)).toEqual([block.id, slash.id, slash.id, slash.id]);
    expect(opening.deck).toEqual([slash, slash]);
    expect(state.deck).toEqual(deck);
  });

  it("refills available Mana on top of the Crystal gain without adding another Crystal", () => {
    const card = { ...cardById["mana-crystals"]!, cost: 0 };
    const trinkets = ["crystal-cradle"];
    expect(play(card, trinkets, { mana: 1, maxMana: 4 })).toMatchObject({ mana: 3, maxMana: 5 });
    expect(play(card, trinkets, { mana: 4, maxMana: 4 })).toMatchObject({ mana: 5, maxMana: 5 });
  });
});
