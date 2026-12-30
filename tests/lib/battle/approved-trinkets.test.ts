import { describe, expect, it } from "vitest";
import { createMixedPotion } from "@/lib/alchemist";
import { drawOpeningHand } from "@/lib/battle/battle-setup";
import { getBattleCardDescriptionInspection } from "@/lib/battle/card-damage-inspection";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { tryDodgeEnemyAttackPacket } from "@/lib/battle/dodge";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { applyEmergencyWish, buildWishOptions, upgradeWishCard } from "@/lib/battle/wish";
import { cardById, companionLibrary, type BattleCard, type CompanionDefinition } from "@/lib/game-data";
import { computeTrinketManifest } from "@/lib/trinkets";
import { withBattleState, regressionBattle, seededRng, type BattleStatePatch } from "../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeDamageCard, makeEffectCard } from "../../fixtures/cards";

function battle(trinketIds: string[], patch: BattleStatePatch = {}) {
  return regressionBattle({
    ...playerHealth(20, 40),
    ...enemyHealth(50),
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
    expect(tryDodgeEnemyAttackPacket(withBattleState(state, { playerCC: { stunSkipTurns: 1 } }), [], true).dodged).toBe(
      false,
    );
    expect(
      tryDodgeEnemyAttackPacket(withBattleState(state, { mana: 0, flags: { dodgeNextAttack: true } }), [], true).dodged,
    ).toBe(true);
  });

  it("adds to card Armor with Forge and to Archery damage with a Companion", () => {
    expect(play("plate-mail", ["rivet-punch"], { playerStatuses: { forge: 1 } }).playerStatuses.armor).toBe(3);
    expect(play("plate-mail", ["rivet-punch"]).playerStatuses.armor).toBe(2);
    const arrow = makeDamageCard("physical", 3, { tags: ["archery"] });
    expect(play(arrow, ["packhunters-fletching"], { activeCompanion: companionLibrary.hedgehog }).enemyHealth).toBe(46);
    expect(play(arrow, ["packhunters-fletching"]).enemyHealth).toBe(47);
  });

  it("checks Forge after card payment and again when scheduled Armor resolves", () => {
    const trinkets = ["rivet-punch"];
    const spent = play("forge-armor", trinkets, { playerStatuses: { forge: 1 } });
    expect(spent.playerStatuses.armor).toBe(3);
    const scheduled = play("stand-firm", trinkets);
    const fortified = withBattleState(scheduled, { playerStatuses: { forge: 1 } });
    expect(advanceToPlayerTurn(fortified).playerStatuses.armor).toBe(3);
    expect(advanceToPlayerTurn(scheduled).playerStatuses.armor).toBe(2);
  });

  it("ticks Burn without losing stacks when Freeze succeeds with too little Burn for Frostfire", () => {
    const trinkets = ["quench-tongs"];
    const enemyMaxHealth = 200;
    const warmed = play("frostbolt", trinkets, { enemyMaxHealth, enemyStatuses: { burn: 4 } });
    expectBattleState(warmed, { enemyCC: { freezeSkipTurns: 0 }, enemyStatuses: { burn: 4 } });
    const frozen = play("frostbolt", trinkets, { enemyMaxHealth, enemyStatuses: { burn: 4, freeze: 50 } });
    const withoutTongs = play("frostbolt", [], { enemyMaxHealth, enemyStatuses: { burn: 4, freeze: 50 } });
    expect(frozen.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expect(frozen.enemyStatuses.burn).toBe(4);
    expect(frozen.enemyHealth).toBe(withoutTongs.enemyHealth - 4);
    const nextTick = tickEnemyStatuses(frozen, []);
    expect(nextTick.enemyHealth).toBe(frozen.enemyHealth - 4);
    expect(nextTick.enemyStatuses.burn).toBe(2);
    const eternal = play("frostbolt", trinkets, {
      enemyMaxHealth,
      enemyStatuses: { burn: 4, freeze: 50 },
      encounterBenefits: ["eternal-flame"],
    });
    expect(eternal.enemyHealth).toBe(frozen.enemyHealth);
    expect(eternal.enemyStatuses.burn).toBe(4);
    const immune = play("frostbolt", trinkets, {
      enemyMaxHealth,
      enemyStatuses: { burn: 4, freeze: 50 },
      enemyCC: { cooldown: 1 },
    });
    expectBattleState(immune, { enemyCC: { freezeSkipTurns: 0 }, enemyStatuses: { burn: 4 } });
  });

  it("keeps Banked Ember for the first natural Burn tick after Quench Tongs", () => {
    const quenched = play("frostbolt", ["quench-tongs"], {
      enemyMaxHealth: 200,
      enemyStatuses: { burn: 8, freeze: 50 },
      gearEffects: { firstBurnTickPreserve: 2 },
    });
    expect(quenched.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expect(quenched.enemyStatuses.burn).toBe(8);

    const firstNaturalTick = tickEnemyStatuses(quenched, []);
    expect(firstNaturalTick.enemyHealth).toBe(quenched.enemyHealth - 8);
    expect(firstNaturalTick.enemyStatuses.burn).toBe(6);
    expect(tickEnemyStatuses(firstNaturalTick, []).enemyStatuses.burn).toBe(3);
  });

  it("adds one full Burn tick to an undiminished Frostfire on a prepared Freeze", () => {
    const prepared = {
      enemyHealth: 100,
      enemyMaxHealth: 100,
      enemyStatuses: { burn: 16, freeze: 100 },
      enemyMitigation: { armor: 25 },
    };
    const native = play("frostbolt", [], prepared);
    const equipped = play("frostbolt", ["quench-tongs"], prepared);
    expect(native.enemyMitigation.armor).toBe(0);
    expect(equipped.enemyHealth).toBe(native.enemyHealth - 16);
    expectBattleState(equipped, { enemyMitigation: { armor: 0 }, enemyStatuses: { burn: 0 } });
  });

  it("shows the Quench tick beside the hit, separately from Frostfire's payoff", () => {
    const card = cardById.frostbolt!;
    const state = battle(["quench-tongs"], { enemyStatuses: { burn: 8, freeze: 100 }, hand: [card] });
    const burns = playBattleCardResolved(state, card.id, 0).combatTexts.filter(
      (event) => event.kind === "damage" && event.stat === "burn",
    );
    expect(burns[0]).toMatchObject({ amount: 8, periodic: true, feedback: "primary" });
    expect(burns[0]).not.toHaveProperty("reactionId");
    expect(burns.slice(1).every((event) => event.kind === "damage" && event.reactionId === "frostfire")).toBe(true);
  });

  it("ends the fight on a lethal Quench tick without announcing Frostfire", () => {
    const card = cardById.frostbolt!;
    const state = battle(["quench-tongs"], {
      enemyHealth: 30,
      enemyMaxHealth: 100,
      enemyStatuses: { burn: 40, freeze: 100 },
      hand: [card],
    });
    const result = playBattleCardResolved(state, card.id, 0);
    expect(result.state.enemyHealth).toBe(0);
    expect(result.combatTexts.filter((event) => event.kind === "notice" && event.signal === "reaction")).toEqual([]);
  });

  it("ticks Burn when multiplying Freeze without an attack", () => {
    const multiplier = makeEffectCard({ kind: "multiply-enemy-status", status: "freeze", factor: 2 });
    const prepared = {
      enemyStatuses: { burn: 5, freeze: 14 },
    };
    const result = play(multiplier, ["quench-tongs"], prepared);
    expect(result.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expectBattleState(result, { enemyHealth: 45, enemyStatuses: { burn: 5 } });
  });

  it("adds Bleed after a Health cost and never pays it again on the follow-up Poison hit", () => {
    const trinkets = ["bloodglass-lancet", "barbed-fang"];
    const paid = play("blood-offering", trinkets, { deck: [cardById.slash!] });
    expectBattleState(paid, { playerHealth: 19, enemyStatuses: { bleed: 1 } });
    const poison = makeDamageCard("poison", 2);
    const bleeding = play(poison, trinkets, { enemyStatuses: { bleed: paid.enemyStatuses.bleed } });
    const fresh = play(poison, trinkets);
    expect(bleeding.enemyHealth).toBe(fresh.enemyHealth);
    expect(bleeding.enemyStatuses.poison).toBe(fresh.enemyStatuses.poison + 1);
    expect(bleeding.enemyStatuses.bleed).toBe(1);
    expect(play("blood-offering", trinkets, { playerHealth: 1 }).enemyStatuses.bleed).toBe(0);
  });

  it("does not apply Barbed Fang to a Companion Poison hit", () => {
    const activeCompanion: CompanionDefinition = {
      ...companionLibrary.hedgehog!,
      turnStartEffects: [{ kind: "damage", damageType: "poison", amount: 2 }],
    };
    const initial = { activeCompanion, enemyStatuses: { bleed: 3 } };
    const control = processCompanionTurnStart(battle([], initial), []);
    const equipped = processCompanionTurnStart(battle(["barbed-fang"], initial), []);
    expect(control.enemyStatuses.poison).toBeGreaterThan(0);
    expect(equipped.enemyStatuses.poison).toBe(control.enemyStatuses.poison);
  });

  it("cleanses on healing and utility Potion use, including at full Health", () => {
    const trinkets = ["purifying-salts", "menders-bobbin"];
    const patch = { playerStatuses: { poison: 2 } };
    const healed = play("health-potion", trinkets, patch);
    expectBattleState(healed, { playerHealth: 29, playerStatuses: { poison: 0 } });
    const fullHealth = { ...patch, playerHealth: 40 };
    expect(play("health-potion", trinkets, fullHealth).playerStatuses.poison).toBe(0);
    expect(play("mana-potion", trinkets, fullHealth).playerStatuses.poison).toBe(0);
    const nonPotion = play("heal", trinkets, patch);
    expectBattleState(nonPotion, { playerHealth: 25, playerStatuses: { poison: 2 } });
    expect(play("soothing-balm", trinkets).flags.balmHealing).toBe(4);
  });

  it("settles mixed Potion healing with Salts and Sin-Eater without repeating cleanse rewards", () => {
    const mixed = createMixedPotion(cardById["health-potion"]!, cardById["mana-potion"]!);
    const starting = { playerStatuses: { poison: 3, bleed: 3 }, playerMaxHealth: 60 };
    const baseline = play(mixed, [], starting);
    const withTrinkets = play(mixed, ["purifying-salts", "sin-eaters-lantern", "menders-bobbin"], starting);
    expect(withTrinkets.playerHealth - baseline.playerHealth).toBe(
      1 + computeTrinketManifest(["sin-eaters-lantern"]).sinEaterHealOnHarmfulStatusRemove,
    );
    expect(Number(withTrinkets.playerStatuses.poison > 0) + Number(withTrinkets.playerStatuses.bleed > 0)).toBe(1);
  });

  it("adds Mender's Bobbin healing once per Mixed Potion, whether or not its healing effects fold", () => {
    const healthPotion = cardById["health-potion"]!;
    const starting = { playerMaxHealth: 80 };
    for (const ingredient of [healthPotion, cardById["panacea-potion"]!]) {
      const mixed = createMixedPotion(healthPotion, ingredient);
      const baseHealing = play(mixed, [], starting).playerHealth;
      expect(play(mixed, ["menders-bobbin"], starting).playerHealth).toBe(baseHealing + 1);

      const repeat = { ...starting, flags: { playNextCardTwice: true } };
      const repeatedBaseHealing = play(mixed, [], repeat).playerHealth;
      expect(play(mixed, ["menders-bobbin"], repeat).playerHealth).toBe(repeatedBaseHealing + 2);
    }
  });

  it("cleanses again when a Potion repeats through the ordinary card repeat", () => {
    const result = play("mana-potion", ["purifying-salts"], {
      flags: { playNextCardTwice: true },
      playerStatuses: { poison: 2, bleed: 2 },
    });
    expect(result.playerStatuses).toMatchObject({ poison: 0, bleed: 0 });
  });

  it("widens each card Wish offer while keeping the emergency offer and number of picks intact", () => {
    const trinkets = ["oracles-mirror"];
    const offered = play("wishing-potion", trinkets, { encounterBenefits: ["wishful"] });
    expect(offered.wishOptions).toHaveLength(5);
    expect(offered.wishQueue.map((options) => options.length)).toEqual([4]);
    expect(applyEmergencyWish(battle(trinkets)).wishOptions).toHaveLength(3);
  });

  it("preserves the ordinary Wish options and adds a distinct choice from the same eligible pool", () => {
    const source = cardById.wish!;
    const deck = [cardById.frostbolt!, cardById["wishing-potion"]!, cardById["wolf-companion"]!];
    for (let seed = 1; seed <= 16; seed++) {
      const before = (): BattleStatePatch => ({ deck, rng: seededRng(seed), encounterBenefits: ["wishful"] });
      const without = buildWishOptions(battle([], before()), source);
      const equipped = buildWishOptions(battle(["oracles-mirror"], before()), source);
      expect(equipped.slice(0, without.length)).toEqual(without);
      expect(equipped).toHaveLength(without.length + 1);
      expect(new Set(equipped.map(({ id }) => id)).size).toBe(equipped.length);
      expect(equipped.some(({ id }) => id === source.id)).toBe(false);
    }
  });

  it("adds summon Armor alongside existing Block", () => {
    const card = makeEffectCard({ kind: "summon-companion", companionId: "hedgehog" });
    const summoned = play(card, ["handlers-glove"], {
      gearEffects: { blockOnCompanionSummon: 3 },
      encounterBenefits: ["eager-pack"],
    });
    expect(summoned.activeCompanion?.id).toBe("hedgehog");
    expect(summoned.playerStatuses).toMatchObject({ armor: 2, block: 3 });
    const next = play("slash", ["handlers-glove"], { activeCompanion: summoned.activeCompanion });
    expect(next.playerStatuses.armor).toBe(0);
  });

  it("brings an actual Block grant into the normal opening draw and preserves natural Block draws", () => {
    const block = cardById.block!;
    const slash = cardById.slash!;
    const hook = cardById["hook-arrow"]!;
    const deck = [block, slash, slash, slash, slash, hook];
    const state = battle(["guards-pennant"], { deck });
    const opening = drawOpeningHand(state);
    expect(opening.hand.map(({ id }) => id)).toEqual([block.id, hook.id, slash.id, slash.id]);
    expect(opening.deck).toEqual([slash, slash]);
    expect(state.deck).toEqual(deck);
    const shieldBash = cardById["shield-bash"]!;
    const naturalDeck = [block, slash, slash, slash, slash, shieldBash];
    const natural = drawOpeningHand(battle(["guards-pennant"], { deck: naturalDeck }));
    expect(natural.hand.map(({ id }) => id)).toEqual([shieldBash.id, slash.id, slash.id, slash.id]);
  });

  it.each([1, 4])("draws a card on Crystal gain at %s Mana alongside the normal Mana gain", (mana) => {
    const card = { ...cardById["mana-crystals"]!, cost: 0 };
    const trinkets = ["crystal-cradle"];
    const result = play(card, trinkets, { mana, maxMana: 4, deck: [cardById.slash!] });
    expect(result).toMatchObject({ mana: mana + 1, maxMana: 5 });
    expect(result.hand.map(({ id }) => id)).toEqual(["slash"]);
    expect(result.exhausted.map(({ id }) => id)).toEqual([card.id]);
  });

  it("uses the ordinary emergency Wish when Crystal Cradle draws from an empty deck", () => {
    const card = { ...cardById["mana-crystals"]!, cost: 0 };
    expect(play(card, ["crystal-cradle"]).wishOptions).toHaveLength(3);
    expect(play(card, []).wishOptions).toBeNull();
  });

  it("keeps the upgraded Mana Crystal amount visible while Crystal Cradle draws one card", () => {
    const card = upgradeWishCard(cardById["mana-crystals"]!);
    const state = battle(["crystal-cradle"], {
      hand: [card],
      deck: [cardById.slash!, cardById.block!],
    });

    expect(getBattleCardDescriptionInspection(card, state).effects).toEqual([{ kind: "gain-max-mana", amount: 2 }]);
    const played = playBattleCardResolved(state, card.id, 0).state;
    expect(played.maxMana).toBe(state.maxMana + 2);
    expect(played.hand.map(({ id }) => id)).toEqual(["block"]);
    expect(played.deck.map(({ id }) => id)).toEqual(["slash"]);
  });
});
