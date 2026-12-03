import { makeDamageCard, makeTestCard as makeEnemyTestCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { createBattleState, processCompanionTurnStart, tickEnemyStatuses, tickPlayerStatuses } from "@/lib/battle";
import { createBattleStartState } from "@/lib/battle/battle-setup";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { applyGearCcPhysicalDamage } from "@/lib/battle/scaled-damage";
import { computeEffectiveCost } from "@/lib/battle/card-cost-rules";
import { addEnemyStatus } from "@/lib/battle/status-state";
import { applyLifestealAndPlayerHitTriggers } from "@/lib/battle/follow-up-hit-resolution";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { applyWishEffect, chooseWishCard } from "@/lib/battle/wish";
import { detonateEnemyStatuses } from "@/lib/battle/dot-resolve";
import { tryDodgeEnemyAttackPacket, tryDodgePlayerAttackPacket } from "@/lib/battle/dodge";
import { normalizePersistedBattleState } from "@/lib/validation/normalize-persisted-battle-state";
import { ENCOUNTER_TRAITS, type EncounterCombatTraitId } from "@/lib/content-systems/encounter-traits";
import { cardById, enemyById, type BattleCard, type DamageType } from "@/lib/game-data";
import { patchBattleState, type BattleStatePatch } from "../../fixtures/battle";

function state(overrides: BattleStatePatch = {}) {
  return patchBattleState(
    {
      contentSystemType: "labyrinth",
      enemyHealth: 100,
      enemyMaxHealth: 100,
      currentEnemy: { id: "modifier-test-enemy", traits: [] },
      rng: () => 0.99,
      ...overrides,
    },
    { enemyAbilityPressure: 0.95 },
  );
}

function attack(type: DamageType = "physical", amount = 4, overrides: Partial<BattleCard> = {}): BattleCard {
  return makeEnemyTestCard({
    id: "attack",
    uid: 1,
    title: "Attack",
    descriptionLines: [],
    cost: 0,
    effects: [{ kind: "damage", damageType: type, amount }],
    ...overrides,
  });
}

function enemy(...ids: EncounterCombatTraitId[]) {
  return { id: "modifier-test-enemy", traits: ids.map((id) => ENCOUNTER_TRAITS[id].enemyTrait) };
}

function play(current: ReturnType<typeof state>, card: BattleCard) {
  return playBattleCardResolved({ ...current, hand: [card] }, card.id, 0).state;
}

describe("Labyrinth player benefits", () => {
  it.each([
    ["heavy-hand", "physical"],
    ["consecrated", "holy"],
    ["wildheart", "nature"],
  ] as const)("%s doubles one attack, survives saving, and resets next turn", (id, type) => {
    const card = attack(type);
    const first = play(state({ encounterBenefits: [id] }), card);
    expect(first.enemyHealth).toBe(92);
    const saved = normalizePersistedBattleState(JSON.parse(JSON.stringify(first)));
    const second = play({ ...saved, rng: () => 0.99 }, card);
    expect(second.enemyHealth).toBe(88);
    expect(
      play(
        endPlayerTurn({ ...second, currentEnemy: { ...second.currentEnemy, abilityIds: ["block", "bash", "slash"] } })
          .state,
        card,
      ).enemyHealth,
    ).toBe(80);
  });

  it("Unbroken preserves player Block through ordinary and extra turns", () => {
    const ordinary = endPlayerTurn(state({ encounterBenefits: ["unbroken"], playerStatuses: { block: 9 } })).state;
    const haste = endPlayerTurn(
      state({ encounterBenefits: ["unbroken"], playerStatuses: { block: 9, haste: 1 } }),
    ).state;
    expect(ordinary.playerStatuses.block).toBe(9);
    expect(haste.playerStatuses.block).toBe(9);
    expect(endPlayerTurn(state({ playerStatuses: { block: 9 } })).state.playerStatuses.block).toBe(5);
  });

  it("Forge remains persistent with White Heat", () => {
    const next = play(
      state({
        encounterBenefits: ["white-heat"],
        playerStatuses: { forge: 3 },
        gearEffects: { forgeEveryThreeTurns: 1 },
      }),
      attack(),
    );
    expect(next.playerStatuses.forge).toBe(3);
    expect(next.enemyHealth).toBe(93);
  });

  it("Ironclad prevents Armor decay from attacks and harmful statuses", () => {
    const current = state({
      encounterBenefits: ["ironclad"],
      playerStatuses: { armor: 2, poison: 2 },
    });
    expect(applyEnemyAbility(current, makeDamageCard("physical", 5), []).playerStatuses.armor).toBe(2);
    expect(tickPlayerStatuses(current, []).playerStatuses.armor).toBe(2);
  });

  it("Eternal Flame preserves Burn; Venomous slows Poison with minimum decay", () => {
    const current = state({ encounterBenefits: ["eternal-flame", "venomous"], enemyStatuses: { burn: 8, poison: 10 } });
    const next = tickEnemyStatuses(current, []);
    expect(next.enemyHealth).toBe(82);
    expect(next.enemyStatuses.burn).toBe(8);
    expect(next.enemyStatuses.poison).toBe(9);
    expect(
      tickEnemyStatuses(state({ encounterBenefits: ["venomous"], enemyStatuses: { poison: 1 } }), []).enemyStatuses
        .poison,
    ).toBe(0);
    expect(detonateEnemyStatuses(current, ["burn"], []).enemyStatuses.burn).toBe(0);
  });

  it("remaining Poison damage uses Venomous decay", () => {
    const next = detonateEnemyStatuses(
      state({ encounterBenefits: ["venomous"], enemyStatuses: { poison: 10 } }),
      ["poison"],
      [],
      "remaining-ticks",
    );
    expect(next.enemyHealth).toBe(45);
    expect(next.enemyStatuses.poison).toBe(0);
  });

  it.each([
    ["thunderstruck", "stun"],
    ["bitter-cold", "freeze"],
    ["deep-wounds", "bleed"],
  ] as const)("%s doubles buildup without doubling immediate damage", (id, type) => {
    const next = play(state({ encounterBenefits: [id] }), attack(type));
    expect(next.enemyHealth).toBe(96);
    expect(next.enemyStatuses[type]).toBe(8);
  });

  it("Stun and Freeze benefits still respect enemy immunity and resistance", () => {
    const current = state({ encounterBenefits: ["thunderstruck", "bitter-cold"], enemyCC: { cooldown: 1 } });
    expect(addEnemyStatus(current, "stun", 4).enemyStatuses.stun).toBe(0);
    expect(addEnemyStatus(current, "freeze", 4).enemyStatuses.freeze).toBe(0);
    expect(
      addEnemyStatus(state({ encounterBenefits: ["bitter-cold"], currentEnemy: enemy("winterborn") }), "freeze", 4)
        .enemyStatuses.freeze,
    ).toBe(4);
  });

  it("Blood Feast doubles Leech and caps healing at maximum Health", () => {
    const current = state({ encounterBenefits: ["blood-feast"], playerHealth: 10, playerMaxHealth: 30 });
    expect(applyLifestealAndPlayerHitTriggers(current, 8, []).playerHealth).toBe(18);
    expect(applyLifestealAndPlayerHitTriggers({ ...current, playerHealth: 29 }, 8, []).playerHealth).toBe(30);
  });

  it("Wishful expands only the first Wish, including multiple queued Wishes", () => {
    const card = attack();
    let next = applyWishEffect(state({ encounterBenefits: ["wishful"] }), card, 2, []);
    expect(next.wishOptions).toHaveLength(4);
    expect(next.wishQueue[0]).toHaveLength(3);
    next = chooseWishCard(next, next.wishOptions![0]!.id);
    next = chooseWishCard(next, next.wishOptions![0]!.id);
    next = endPlayerTurn(next).state;
    expect(applyWishEffect(next, card, 1, []).wishOptions).toHaveLength(4);
  });

  it("Fleeting applies to Consume cards; Quickdraw is spent once per turn", () => {
    const arrow = attack("physical", 1, { cost: 2, tags: ["archery"] });
    const current = state({ encounterBenefits: ["fleeting", "quickdraw"] });
    expect(computeEffectiveCost(current, { ...arrow, consume: true }).effectiveCost).toBe(0);
    const next = play(current, arrow);
    expect(computeEffectiveCost(next, arrow).effectiveCost).toBe(2);
    expect(computeEffectiveCost(endPlayerTurn(next).state, arrow).effectiveCost).toBe(1);
    expect(computeEffectiveCost(current, { ...arrow, consume: true, cost: 0 }).effectiveCost).toBe(0);
  });

  it("starting benefits initialize once and clear for non-Labyrinth battles", () => {
    const options = {
      runDeck: [],
      currentEnemy: state().currentEnemy,
      encounterBenefits: ["phoenix-nest", "wellspring", "bramblecoat"] as const,
      rng: () => 0.99,
      appliesFightPacing: false,
    };
    const next = createBattleState({
      ...options,
      encounterBenefits: [...options.encounterBenefits],
      contentSystemType: "labyrinth",
    });
    expect(next.playerStatuses.phoenixFeather).toBe(1);
    expect(next.playerStatuses.thorns).toBe(3);
    expect(next.mana).toBe(next.maxMana + 1);
    expect(
      endPlayerTurn({ ...next, playerStatuses: { ...next.playerStatuses, thorns: 0 } }).state.playerStatuses.thorns,
    ).toBe(3);
    const ordinary = createBattleState({
      ...options,
      encounterBenefits: [...options.encounterBenefits],
      contentSystemType: "campaign",
    });
    expect(ordinary.encounterBenefits).toEqual([]);
    expect(ordinary.mana).toBe(ordinary.maxMana);
  });

  it("Eager Pack acts twice on summoning without consuming first-attack bonuses", () => {
    const companion = cardById["wolf-companion"]!;
    const ordinary = play(state({ mana: 10 }), companion);
    const eager = play(state({ mana: 10, encounterBenefits: ["eager-pack", "heavy-hand"] }), companion);
    expect(ordinary.enemyHealth).toBe(100);
    const twice = processCompanionTurnStart(processCompanionTurnStart(ordinary, []), []);
    expect(eager.enemyHealth).toBe(twice.enemyHealth);
    expect(eager.flags.encounterPhysicalUsed).toBe(false);
    expect(eager.activeCompanion?.id).toBe("wolf");
  });

  it("Elusive helps player Dodge without changing enemy Dodge", () => {
    const current = state({ encounterBenefits: ["elusive"], rng: () => 0.1 });
    expect(tryDodgeEnemyAttackPacket(current, [], true).dodged).toBe(true);
    expect(tryDodgePlayerAttackPacket(current, [])).toBeNull();
    expect(
      tryDodgeEnemyAttackPacket(
        { ...current, rng: () => 0.8, gearEffects: { ...current.gearEffects, dodgeChance: 100 } },
        [],
        true,
      ).dodged,
    ).toBe(false);
  });

  it("Restorative heals before the enemy attack, once per turn", () => {
    const next = endPlayerTurn(
      state({
        encounterBenefits: ["restorative"],
        currentEnemy: { abilityIds: ["block", "bash", "slash"] },
        playerHealth: 10,
      }),
    ).state;
    expect(next.playerHealth).toBe(8);
    const dead = endPlayerTurn(
      state({ encounterBenefits: ["restorative"], playerHealth: 0, deathsDoorUsed: true }),
    ).state;
    expect(dead.playerHealth).toBe(0);
  });
});

describe("Labyrinth enemy modifiers", () => {
  it("Unbreakable preserves Armor while enemy Forge persists through attacks", () => {
    const current = state({
      currentEnemy: enemy("unbreakable"),
      enemyMitigation: { armor: 2, forge: 3 },
    });
    const hit = play(current, attack());
    expect(hit.enemyMitigation.armor).toBe(2);
    const next = applyEnemyAbility(hit, makeDamageCard("physical", 4), []);
    expect(next.enemyMitigation.forge).toBe(3);
    expect(next.playerHealth).toBe(current.playerHealth - 7);
  });

  it("Entrenched preserves enemy Block", () => {
    expect(
      endPlayerTurn(
        state({
          currentEnemy: { ...enemy("entrenched"), abilityIds: ["slash", "block", "plate-mail"] },
          enemyMitigation: { block: 9 },
        }),
      ).state.enemyMitigation.block,
    ).toBe(9);
  });

  it.each([
    ["toxic", "poison"],
    ["bloodletter", "bleed"],
  ] as const)("%s applies its damage type", (id, type) => {
    const next = endPlayerTurn(state({ currentEnemy: enemy(id) })).state;
    expect(next.playerHealth).toBe(29);
    expect(next.playerStatuses[type]).toBe(1);
  });

  it.each([
    ["thornhide", 2],
    ["briar-crown", 4],
  ] as const)("%s spends its starting Thorns on contact and regrows them on the enemy turn", (id, minimum) => {
    const current = createBattleStartState({
      runDeck: [],
      currentEnemy: { ...enemyById.skeleton, traits: enemy(id).traits },
      contentSystemType: "labyrinth",
      rng: () => 0.99,
      appliesFightPacing: false,
      trackMetrics: true,
    });
    expect(current.enemyStatuses.thorns).toBe(minimum);
    const first = play(current, attack());
    expect(first.playerHealth).toBe(current.playerHealth - minimum);
    expect(first.enemyStatuses.thorns).toBe(0);
    expect(first.battleMetrics?.enemyAbilityActivations[id]).toBe(1);
    const second = play(first, attack());
    expect(second.enemyHealth).toBeLessThan(first.enemyHealth);
    expect(second.playerHealth).toBe(first.playerHealth);
    expect(endPlayerTurn(first).state.enemyStatuses.thorns).toBe(minimum);
    const dodged = play({ ...current, rng: () => 0 }, attack());
    expect(dodged.playerHealth).toBe(current.playerHealth);
    expect(dodged.enemyStatuses.thorns).toBe(minimum);
  });

  it("Ravenous leeches from actual damage and its following Bleed tick", () => {
    const current = state({
      currentEnemy: enemy("ravenous"),
      enemyHealth: 50,
    });
    const next = applyEnemyAbility(current, makeDamageCard("bleed", 4), []);
    expect(next.enemyHealth).toBe(52);
    expect(tickPlayerStatuses(next, []).enemyHealth).toBe(54);
    const blocked = applyEnemyAbility(
      { ...current, playerStatuses: { ...current.playerStatuses, block: 10 } },
      makeDamageCard("bleed", 4),
      [],
    );
    expect(blocked.enemyHealth).toBe(50);
  });

  it("Second Wind triggers once, survives saves, and cannot revive enemies", () => {
    const current = state({ currentEnemy: enemy("second-wind"), enemyHealth: 60 });
    const next = play(current, attack("holy", 15));
    expect(next.enemyHealth).toBe(65);
    const restored = normalizePersistedBattleState(JSON.parse(JSON.stringify(next)));
    expect(play({ ...restored, rng: () => 0.99 }, attack("holy", 20)).enemyHealth).toBe(45);
    expect(play(current, attack("holy", 70)).enemyHealth).toBe(0);
  });

  it("Desperation strengthens Physical attacks only below half Health", () => {
    const current = state({
      currentEnemy: enemy("executioner"),
      enemyHealth: 49,
    });
    expect(applyEnemyAbility(current, makeDamageCard("physical", 4), []).playerHealth).toBe(22);
    expect(applyEnemyAbility({ ...current, enemyHealth: 50 }, makeDamageCard("physical", 4), []).playerHealth).toBe(26);
  });

  it("Thick Hide reuses the existing 50% Physical resistance", () => {
    expect(play(state({ currentEnemy: enemy("thick-hide") }), attack("physical", 8)).enemyHealth).toBe(96);
  });

  it.each([1, 10])(
    "Whitehot starts with exactly 1 persistent Forge at room %i without replaying on resume",
    (battleRooms) => {
      const initial = createBattleState({
        runDeck: [],
        currentEnemy: { ...state().currentEnemy, traits: enemy("whitehot").traits },
        contentSystemType: "labyrinth",
        totalRooms: battleRooms,
        rng: () => 0.99,
        appliesFightPacing: false,
      });
      expect(initial.enemyMitigation.forge).toBe(1);
      const hit = applyEnemyAbility(initial, makeDamageCard("physical", 1), []);
      expect(hit.enemyMitigation.forge).toBe(1);
      const resumed = normalizePersistedBattleState(JSON.parse(JSON.stringify(hit)));
      expect(resumed.enemyMitigation.forge).toBe(1);
      expect(resumed.currentEnemy.traits).toContainEqual(ENCOUNTER_TRAITS.whitehot.enemyTrait);
      const purged = normalizePersistedBattleState(
        JSON.parse(JSON.stringify({ ...hit, enemyMitigation: { ...hit.enemyMitigation, forge: 0 } })),
      );
      expect(purged.enemyMitigation.forge).toBe(0);
    },
  );

  it("Shielded Arrival grants six enemy Block before the first turn", () => {
    const next = createBattleState({
      runDeck: [],
      currentEnemy: { ...state().currentEnemy, traits: enemy("shielded-arrival").traits },
      contentSystemType: "labyrinth",
      rng: () => 0.99,
      appliesFightPacing: false,
    });
    expect(next.enemyMitigation.block).toBe(6);
  });

  it.each([
    ["thick-hide", "physical"],
    ["burn-resistance", "burn"],
    ["venom-ward", "poison"],
    ["crimson-ward", "bleed"],
    ["sunward", "holy"],
    ["frostbound-ward", "freeze"],
    ["thunder-ward", "stun"],
    ["grove-ward", "nature"],
  ] as const)("%s halves %s damage", (id, type) => {
    expect(play(state({ currentEnemy: enemy(id) }), attack(type, 8)).enemyHealth).toBe(96);
  });

  it("Glacial Surge halves Freeze once even with Frostbound Ward and preserves Thawing", () => {
    const frostwarden = enemyById.frostwarden;
    const warded = {
      ...frostwarden,
      traits: [...frostwarden.traits, ENCOUNTER_TRAITS["frostbound-ward"].enemyTrait],
    };
    expect(play(state({ currentEnemy: frostwarden }), attack("freeze", 8)).enemyHealth).toBe(96);
    expect(play(state({ currentEnemy: warded }), attack("freeze", 8)).enemyHealth).toBe(96);
    expect(play(state({ currentEnemy: frostwarden }), attack("burn", 8)).enemyHealth).toBe(90);
  });

  it("Sundered Guard removes Block before attack damage", () => {
    const current = state({ currentEnemy: enemy("sundered-guard"), playerStatuses: { block: 6 } });
    const texts: Parameters<typeof applyEnemyAbility>[2] = [];
    const next = applyEnemyAbility(current, makeDamageCard("physical", 5), texts);
    expect(next.playerHealth).toBe(current.playerHealth - 1);
    expect(next.playerStatuses.block).toBe(0);
    expect(texts.filter((text) => text.stat === "block" && text.kind === "damage").length).toBeGreaterThan(0);
  });

  it("Sundered Guard triggers Block depletion rewards when its strip removes the last Block", () => {
    const current = state({
      currentEnemy: enemy("sundered-guard"),
      playerHealth: 20,
      playerStatuses: { block: 2 },
      talentEffects: { blockDepletedHeal: 3 },
    });
    const next = applyEnemyAbility(current, makeDamageCard("physical", 2), []);
    expect(next.playerStatuses.block).toBe(0);
    expect(next.playerHealth).toBe(21);
  });

  it("Unbinding Strike Purges a buff on each landed attack", () => {
    const current = state({ currentEnemy: enemy("unbinding-strike"), playerStatuses: { block: 10, forge: 2 } });
    const texts: Parameters<typeof applyEnemyAbility>[2] = [];
    const next = applyEnemyAbility(current, makeDamageCard("physical", [2, 2]), texts);
    expect(next.playerStatuses.block).toBe(0);
    expect(next.playerStatuses.forge).toBe(0);
    expect(texts.filter((text) => text.kind === "notice" && text.signal === "purge")).toHaveLength(2);
  });

  it("legacy snapshots default to no player benefits", () => {
    const saved = JSON.parse(JSON.stringify(state()));
    delete saved.encounterBenefits;
    delete saved.flags.encounterPhysicalUsed;
    const restored = normalizePersistedBattleState(saved);
    expect(restored.encounterBenefits).toEqual([]);
    expect(restored.flags.encounterPhysicalUsed).toBe(false);
  });
});

describe("enemy reactions to crowd-control gear damage", () => {
  it("triggers Second Wind once on a surviving half-Health crossing", () => {
    const current = state({ currentEnemy: enemy("second-wind"), enemyHealth: 60 });
    const next = applyGearCcPhysicalDamage(current, 15, []);
    expect(next.enemyHealth).toBe(65);
    expect(next.flags.secondWindTriggered).toBe(true);
    expect(applyGearCcPhysicalDamage(next, 20, []).enemyHealth).toBe(45);
    expect(applyGearCcPhysicalDamage(current, 70, []).enemyHealth).toBe(0);
  });

  it("triggers Divine Aegis on a half-Health crossing", () => {
    const current = state({ currentEnemy: enemy("divine-aegis"), enemyHealth: 60 });
    const next = applyGearCcPhysicalDamage(current, 15, []);
    expect(next.flags.divineAegisTriggered).toBe(true);
    expect(next.enemyMitigation.armor).toBeGreaterThan(current.enemyMitigation.armor);
    expect(next.enemyMitigation.block).toBeGreaterThan(current.enemyMitigation.block);
  });
});
