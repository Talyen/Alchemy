import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeTestCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { addEnemyStatus, tickEnemyStatuses, tickPlayerStatuses } from "@/lib/battle";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { processEncounterTraitActionDamage, regrowEnemyThorns } from "@/lib/battle/encounter-trait-events";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { ENCOUNTER_TRAITS } from "@/lib/content-systems/encounter-traits";
import { companionLibrary, enemyById, type BattleCard, type BestiaryEntry } from "@/lib/game-data";
import { resolvePendingBattleReactions } from "@/lib/battle/enemy-attack-damage";
import { damageEnemyHealth } from "@/lib/battle/health-state";
import { normalizePersistedBattleState } from "@/lib/validation/normalize-persisted-battle-state";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import {
  addEnemyMitigationWithCombatText,
  processEncounterTraitHealthThreshold,
} from "@/lib/battle/encounter-trait-health-threshold";
import { addEnemyMitigation } from "@/lib/battle/enemy-mitigation-state";
import type { CombatTextEvent } from "@/lib/battle/types";
import { withBattleState, regressionBattle, patchBattleState } from "../../fixtures/battle";
import { defaultCcState } from "../../fixtures/default-battle-state";
import { playerHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";

function enemyWith(...ids: Array<keyof typeof ENCOUNTER_TRAITS>): BestiaryEntry {
  return {
    id: "trait-test-enemy",
    title: "Trait Test Enemy",
    subtitle: "",
    descriptionLines: [],
    art: "",
    enemyType: "boss",
    traits: ids.map((id) => ENCOUNTER_TRAITS[id].enemyTrait),
    abilityIds: ["slash", "bash", "block"],
  };
}

function card(overrides: Partial<BattleCard> = {}): BattleCard {
  return makeTestCard({
    id: "slash",
    uid: 1,
    title: "Test Card",
    descriptionLines: [],
    cost: 0,
    effects: [cardEffect.damage("physical", 1)],
    ...overrides,
  });
}

describe("encounter trait enemy actions", () => {
  it("keeps both health-loss reactions when an enemy has Cinder Skin and Flickering", () => {
    const state = patchBattleState({
      enemyHealth: 10,
      turn: 1,
      currentEnemy: {
        ...enemyById["fire-elemental"],
        traits: [
          { id: "cinder-skin", title: "Cinder Skin", description: "" },
          { id: "flickering", title: "Flickering", description: "" },
        ],
      },
    });
    const result = damageEnemyHealth(state, 1).state;
    expect(result.flags).toMatchObject({
      enemyAttackDamageReduction: 1,
      cinderSkinUsedThisTurn: true,
      pendingCinderSkinReaction: true,
    });
    expect(state.flags.cinderSkinUsedThisTurn).toBe(false);
  });

  it("resolves trait damage in authored order and stops riders after a lethal hit", () => {
    const state = patchBattleState({
      currentEnemy: enemyWith("toxic", "bloodletter", "combustible", "chilling", "zealot", "concussive"),
      playerHealth: 2,
      deathsDoorUsed: true,
      roomScalingMultiplier: 1,
    });
    const before = structuredClone({ ...state, rng: undefined });
    const texts: Parameters<typeof tickPlayerStatuses>[1] = [];
    const next = processEncounterTraitActionDamage(state, texts);
    expect(next.playerHealth).toBe(0);
    expect(next.playerStatuses).toMatchObject({ poison: 1, bleed: 0, burn: 0, freeze: 0, stun: 0 });
    expect(
      texts.filter((text) => text.kind === "damage" && text.target === "player").map((text) => text.stat),
    ).toMatchObject(["poison", "bleed"]);
    expect({ ...state, rng: undefined }).toEqual(before);
  });

  it("scales buffs and damage with room depth only when the enemy attacks", () => {
    const currentEnemy = {
      ...enemyWith("tempered", "reinforced", "zealot"),
      abilityIds: ["slash", "bash", "frostbolt"],
    };
    const state = patchBattleState(
      { currentEnemy, roomScalingMultiplier: 2, playerHealth: 30 },
      { enemyAbilityPressure: 1 },
    );
    const result = endPlayerTurn(state);
    expectBattleState(result.state, { enemyMitigation: { forge: 2, block: 4 }, playerHealth: 20 });
  });

  it("keeps per-turn stat gains on a skipped enemy action but skips action riders", () => {
    const currentEnemy = enemyWith("tempered", "zealot");
    const state = patchBattleState({
      currentEnemy,
      enemyCC: defaultCcState({ stunSkipTurns: 1 }),
    });
    const result = endPlayerTurn(state);

    expect(result.state.enemyMitigation.forge).toBe(1);
    expect(result.state.playerHealth).toBe(state.playerHealth);
  });

  it("uses battle RNG for Septic", () => {
    const currentEnemy = enemyWith("septic");
    const poison = endPlayerTurn(patchBattleState({ currentEnemy, rng: () => 0.1 })).state;
    const bleed = endPlayerTurn(patchBattleState({ currentEnemy, rng: () => 0.9 })).state;
    expect(poison.playerStatuses.poison).toBe(1);
    expect(bleed.playerStatuses.bleed).toBe(1);
  });

  it("applies Plated, Reinforced, and Overgrowth before the attack", () => {
    const currentEnemy = {
      ...enemyWith("plated", "reinforced", "overgrowth"),
      abilityIds: ["slash", "bash", "frostbolt"],
    };
    const result = endPlayerTurn(
      patchBattleState({
        currentEnemy,
        enemyHealth: 10,
        enemyMaxHealth: 20,
        roomScalingMultiplier: 2,
      }),
    ).state;
    expectBattleState(result, { enemyMitigation: { armor: 2, block: 4 }, enemyHealth: 12 });
  });

  it.each([
    ["combustible", "burn", 1],
    ["chilling", "freeze", 1],
    ["concussive", "stun", 1],
  ] as const)("applies %s typed damage and build-up", (traitId, status, amount) => {
    const currentEnemy = enemyWith(traitId);
    const result = endPlayerTurn(patchBattleState({ currentEnemy })).state;
    expect(result.playerStatuses[status]).toBe(amount);
    expect(result.playerHealth).toBe(30 - amount);
  });

  it("applies Zealot Holy damage without a status rider", () => {
    const currentEnemy = enemyWith("zealot");
    const result = endPlayerTurn(patchBattleState({ currentEnemy })).state;
    expect(result.playerHealth).toBe(28);
  });

  it("Caustic strips scaled Armor even when its hit is blocked", () => {
    const currentEnemy = enemyWith("caustic");
    const base = patchBattleState();
    const result = endPlayerTurn(
      patchBattleState({
        currentEnemy,
        roomScalingMultiplier: 2,
        playerStatuses: { ...base.playerStatuses, block: 10, armor: 3 },
      }),
    ).state;
    expectBattleState(result, { playerStatuses: { armor: 1, poison: 0 } });
  });

  it("Flesheater leeches from its hit and the following Bleed tick", () => {
    const currentEnemy = enemyWith("flesheater");
    const first = endPlayerTurn(patchBattleState({ currentEnemy, enemyHealth: 10, enemyMaxHealth: 20 })).state;
    expectBattleState(first, { enemyHealth: 11, playerStatuses: { bleed: 1 }, pendingEnemyBleedLeechHealing: 1 });

    const second = tickPlayerStatuses(first, []);
    expectBattleState(second, { enemyHealth: 12, pendingEnemyBleedLeechHealing: 0 });
  });
});

describe("encounter trait card events", () => {
  it.each(["thorns", "holy-retribution"] as const)("retaliates against random damage with %s", (trait) => {
    const played = card({ effects: [{ kind: "random-damage", minAmount: 1, maxAmount: 6 }] });
    const state = patchBattleState({
      currentEnemy: enemyWith(trait),
      enemyStatuses: { thorns: trait === "thorns" ? 1 : 0 },
      flags: { legacyEnemyThornsReady: trait === "thorns" },
      playerHealth: 10,
      hand: [played],
      mana: 1,
      turnPhase: "player",
      rng: () => 0.5,
    });
    const result = playBattleCardResolved(state, played.id, 0);
    expect(result.state.playerHealth).toBe(9);
  });

  it("does not retaliate after a lethal multi-hit card", () => {
    const currentEnemy = enemyWith("thorns", "holy-retribution");
    const played = card({
      effects: [cardEffect.damage("physical", 2), cardEffect.damage("burn", 2)],
    });
    const state = patchBattleState({
      currentEnemy,
      enemyHealth: 1,
      enemyMaxHealth: 1,
      enemyStatuses: { thorns: 1 },
      flags: { legacyEnemyThornsReady: currentEnemy.traits.some((trait) => trait.id === "thorns") },
      playerHealth: 10,
      hand: [played],
      mana: 1,
      turnPhase: "player",
    });
    const result = playBattleCardResolved(state, played.id, 0);
    expectBattleState(result.state, { enemyHealth: 0, playerHealth: 10, enemyStatuses: { thorns: 1 } });
  });

  it("only retaliates while holding thorns and regrows the stack each round", () => {
    const currentEnemy = enemyWith("thorns");
    const played = card({ effects: [cardEffect.damage("physical", 1)] });
    const state = patchBattleState({
      currentEnemy,
      enemyHealth: 30,
      enemyMaxHealth: 30,
      enemyStatuses: { thorns: 1 },
      flags: { legacyEnemyThornsReady: currentEnemy.traits.some((trait) => trait.id === "thorns") },
      playerHealth: 10,
      hand: [played, { ...played, uid: 2 }],
      mana: 2,
      turnPhase: "player",
    });
    const first = playBattleCardResolved(state, played.id, 0);
    expectBattleState(first.state, { playerHealth: 9, enemyStatuses: { thorns: 0 } });
    const second = playBattleCardResolved(first.state, played.id, 0);
    expect(second.state.playerHealth).toBe(9);
    const regrown = regrowEnemyThorns(second.state, []);
    expect(regrown.enemyStatuses.thorns).toBe(1);
  });

  it("shares Cinder Skin between spells and Physical cards", () => {
    const spell = card({ id: "spell", uid: 1, effects: [cardEffect.damage("freeze", 2)] });
    const physical = card({ id: "physical", uid: 2 });
    const currentEnemy = {
      ...enemyWith(),
      traits: [{ id: "cinder-skin", title: "Cinder Skin", description: "Reacts to Physical cards" }],
    };
    const state = patchBattleState({ currentEnemy, hand: [spell, physical], mana: 2, playerHealth: 10 });
    const afterSpell = playBattleCardResolved(state, spell.id, 0).state;
    expectBattleState(afterSpell, { playerStatuses: { burn: 1 }, flags: { cinderSkinUsedThisTurn: true } });
    const afterPhysical = playBattleCardResolved(afterSpell, physical.id, 0).state;
    expectBattleState(afterPhysical, { playerStatuses: { burn: 1 }, flags: { cinderSkinUsedThisTurn: true } });
  });

  it("limits cinder-skin and holy-retribution to once per turn each", () => {
    const currentEnemy: BestiaryEntry = {
      ...enemyWith("holy-retribution"),
      traits: [
        ...enemyWith("holy-retribution").traits,
        { id: "cinder-skin", title: "Cinder Skin", description: "Deals 1 Burn damage when attacked\nOnce per turn" },
      ],
    };
    const firstCard = card({ uid: 1, effects: [cardEffect.damage("physical", 2)] });
    const secondCard = card({ uid: 2, effects: [cardEffect.damage("physical", 2)] });
    const state = patchBattleState({
      currentEnemy,
      enemyHealth: 30,
      enemyMaxHealth: 30,
      hand: [firstCard, secondCard],
      mana: 2,
      playerHealth: 10,
      turnPhase: "player",
    });
    const first = playBattleCardResolved(state, firstCard.id, 0);
    expectBattleState(first.state, {
      playerHealth: 8,
      playerStatuses: { burn: 1 },
      flags: { cinderSkinUsedThisTurn: true, holyRetributionUsedThisTurn: true },
    });
    const second = playBattleCardResolved(first.state, secondCard.id, 0);
    expectBattleState(second.state, { playerHealth: 8, playerStatuses: { burn: 1 } });
  });

  it("reactivates Cinder Skin on alternating turns while Holy Retribution resets each turn", () => {
    const currentEnemy: BestiaryEntry = {
      ...enemyWith("holy-retribution"),
      traits: [
        ...enemyWith("holy-retribution").traits,
        { id: "cinder-skin", title: "Cinder Skin", description: "Deals 1 Burn damage when attacked\nOnce per turn" },
      ],
    };
    const firstCard = card({ uid: 1, effects: [cardEffect.damage("physical", 2)] });
    const secondCard = card({ uid: 2, effects: [cardEffect.damage("physical", 2)] });
    const thirdCard = card({ uid: 3, effects: [cardEffect.damage("physical", 2)] });
    const state = patchBattleState({
      currentEnemy,
      enemyHealth: 30,
      enemyMaxHealth: 30,
      hand: [firstCard, secondCard],
      mana: 2,
      playerHealth: 10,
      turnPhase: "player",
    });
    const first = playBattleCardResolved(state, firstCard.id, 0);
    const second = playBattleCardResolved(first.state, secondCard.id, 0);
    const nextTurn = { ...advanceToPlayerTurn(second.state), hand: [thirdCard], mana: 1 };
    expectBattleState(nextTurn, { flags: { cinderSkinUsedThisTurn: false, holyRetributionUsedThisTurn: false } });
    const third = playBattleCardResolved(nextTurn, thirdCard.id, 0);
    expect(third.state.playerHealth).toBe(second.state.playerHealth - 1);
    expect(third.state.playerStatuses.burn).toBe(second.state.playerStatuses.burn);
    const fourthCard = card({ uid: 4, effects: [cardEffect.damage("physical", 2)] });
    const restored = normalizePersistedBattleState(JSON.parse(JSON.stringify(third.state)));
    const alternatingTurn = { ...advanceToPlayerTurn({ ...restored, rng: () => 0.99 }), hand: [fourthCard], mana: 1 };
    const fourth = playBattleCardResolved(alternatingTurn, fourthCard.id, 0);
    expect(fourth.state.playerHealth).toBe(third.state.playerHealth - 2);
    expect(fourth.state.playerStatuses.burn).toBe(third.state.playerStatuses.burn + 1);
  });

  it("moves a played card to its destination when retaliation defeats the player", () => {
    const currentEnemy = enemyWith("thorns");
    const played = card({ consume: true });
    const result = playBattleCardResolved(
      patchBattleState({
        currentEnemy,
        enemyStatuses: { thorns: 1 },
        flags: { legacyEnemyThornsReady: currentEnemy.traits.some((trait) => trait.id === "thorns") },
        hand: [played],
        mana: 1,
        playerHealth: 1,
        deathsDoorUsed: true,
        turnPhase: "player",
      }),
      played.id,
      0,
    );

    expect(result.state.playerHealth).toBe(0);
    expect(result.state.hand).toEqual([]);
    expect(result.state.exhausted).toContainEqual(played);
  });

  it("feeds Insatiable once when one Consume card resolves twice", () => {
    const played = card({ consume: true, effects: [] });
    const state = patchBattleState({
      currentEnemy: enemyWith("insatiable"),
      hand: [played],
      flags: { playNextCardTwice: true },
    });
    const result = playBattleCardResolved(state, played.id, 0).state;
    expect(result.exhausted).toHaveLength(1);
    expect(result.enemyPhysicalDamageBonus).toBe(1);
  });

  it("triggers Consume and Nature once per card, and Jealous once per Wish", () => {
    const currentEnemy = enemyWith("insatiable", "jealous", "rooted");
    const played = card({
      consume: true,
      effects: [cardEffect.damage("nature", 1), cardEffect.wish(3)],
    });
    const state = patchBattleState({ currentEnemy, hand: [played], mana: 1, turnPhase: "player" });
    const result = playBattleCardResolved(state, played.id, 0);
    expectBattleState(result.state, { enemyPhysicalDamageBonus: 4, enemyMitigation: { block: 1 } });
  });

  it("Braced halves Stun build-up", () => {
    const currentEnemy = enemyWith("braced");
    const played = card({ effects: [cardEffect.damage("stun", 4)] });
    const state = patchBattleState({ currentEnemy, hand: [played], mana: 1, turnPhase: "player" });
    const result = playBattleCardResolved(state, played.id, 0).state;
    expect(result.enemyStatuses.stun).toBe(2);
  });

  it("Braced halves indirect Stun build-up", () => {
    const state = patchBattleState({ currentEnemy: enemyWith("braced") });
    expect(addEnemyStatus(state, "stun", 3).enemyStatuses.stun).toBe(2);
  });

  it("uses the persistent Physical bonus on later enemy attacks", () => {
    const currentEnemy = { ...enemyWith("insatiable"), abilityIds: ["block", "bash", "slash"] };
    const played = card({ consume: true, effects: [] });
    const afterCard = playBattleCardResolved(
      patchBattleState({ currentEnemy, hand: [played], mana: 1, turnPhase: "player" }),
      played.id,
      0,
    ).state;
    const afterTurn = endPlayerTurn({
      ...afterCard,
      rng: () => 0.99,
    }).state;
    const withoutBonus = endPlayerTurn({ ...afterCard, enemyPhysicalDamageBonus: 0, rng: () => 0.99 }).state;
    expect(afterTurn.playerHealth).toBe(withoutBonus.playerHealth - 1);
  });

  it("activates Divine Aegis when a DoT crosses half health", () => {
    const currentEnemy = enemyWith("divine-aegis");
    const base = patchBattleState();
    const result = tickEnemyStatuses(
      patchBattleState({
        currentEnemy,
        enemyHealth: 6,
        enemyMaxHealth: 10,
        enemyStatuses: { ...base.enemyStatuses, burn: 2 },
      }),
      [],
    );
    expectBattleState(result, { flags: { divineAegisTriggered: true }, enemyMitigation: { armor: 2, block: 4 } });
  });

  it("activates Divine Aegis when physical bleed detonation crosses half health", () => {
    const currentEnemy = enemyWith("divine-aegis");
    const base = patchBattleState();
    const played = card({ effects: [cardEffect.damage("physical", 1)] });
    const result = playBattleCardResolved(
      patchBattleState({
        currentEnemy,
        enemyHealth: 10,
        enemyMaxHealth: 10,
        enemyStatuses: { ...base.enemyStatuses, bleed: 6 },
        talentEffects: { ...base.talentEffects, physicalDetonatesBleed: true },
        flags: { ...base.flags, nextHitCrit: true },
        hand: [played],
        mana: 1,
        turnPhase: "player",
      }),
      played.id,
      0,
    ).state;
    expectBattleState(result, { flags: { divineAegisTriggered: true }, enemyMitigation: { armor: 2, block: 4 } });
  });

  it("preserves Bleed above Blackfletch range without activating Divine Aegis", () => {
    const currentEnemy = enemyWith("divine-aegis");
    const base = patchBattleState();
    const played = card({
      tags: ["archery"],
      effects: [cardEffect.damage("physical", 1)],
    });
    const result = playBattleCardResolved(
      patchBattleState({
        currentEnemy,
        enemyHealth: 10,
        enemyMaxHealth: 10,
        enemyStatuses: { ...base.enemyStatuses, bleed: 6 },
        gearEffects: { ...base.gearEffects, archeryDetonateBleedPoison: 1 },
        hand: [played],
        mana: 1,
        turnPhase: "player",
      }),
      played.id,
      0,
    ).state;
    expectBattleState(result, {
      flags: { divineAegisTriggered: false },
      enemyHealth: 9,
      enemyStatuses: { bleed: 6 },
      enemyMitigation: { armor: 0, block: 0 },
    });
  });
});

describe("Cinder Skin Health damage reactions", () => {
  const makeState = () =>
    regressionBattle({
      currentEnemy: enemyById["fire-elemental"],
      enemyHealth: 100,
      enemyMaxHealth: 100,
      ...playerHealth(30),
      hand: [card()],
      mana: 1,
    });

  it("lets a Companion trigger the shared reaction before cards and DoTs", () => {
    const state = { ...makeState(), activeCompanion: companionLibrary.wolf };
    const afterCompanion = processCompanionTurnStart(state, []);
    expectBattleState(afterCompanion, { playerHealth: 29, flags: { cinderSkinUsedThisTurn: true } });
    const afterCard = playBattleCardResolved(afterCompanion, afterCompanion.hand[0]!.id, 0).state;
    const afterDot = tickEnemyStatuses(withBattleState(afterCard, { enemyStatuses: { poison: 2 } }), []);
    expectBattleState(afterDot, { playerHealth: 29, playerStatuses: { burn: 1 } });
  });

  it("triggers from nonlethal damage over time but not a lethal tick", () => {
    for (const health of [1, 100]) {
      const state = makeState();
      const next = tickEnemyStatuses(withBattleState(state, { enemyHealth: health, enemyStatuses: { poison: 2 } }), []);
      expect(next.playerHealth).toBe(health === 1 ? 30 : 29);
      expect(next.flags.cinderSkinUsedThisTurn).toBe(health !== 1);
    }
  });

  it("does not spend the reaction on blocked or dodged cards", () => {
    for (const dodge of [false, true]) {
      const state = makeState();
      const prevented = playBattleCardResolved(
        withBattleState(state, { rng: () => (dodge ? 0 : 0.99), enemyMitigation: { block: dodge ? 0 : 20 } }),
        state.hand[0]!.id,
        0,
      ).state;
      expectBattleState(prevented, { enemyHealth: 100, flags: { cinderSkinUsedThisTurn: false }, playerHealth: 30 });
    }
  });

  it("does not retaliate when Consuming cannot add damage to a utility card", () => {
    const played = card({ consume: true, effects: [cardEffect.playerStatus("forge", 1)] });
    const state = makeState();
    const result = playBattleCardResolved(
      withBattleState(state, { hand: [played], gearEffects: { burnOnConsume: 1 } }),
      played.id,
      0,
    ).state;
    expectBattleState(result, {
      playerHealth: 30,
      flags: { pendingCinderSkinReaction: false, cinderSkinUsedThisTurn: false },
    });
  });

  it("retains the first damage trigger even if Second Wind restores the lost Health", () => {
    const state = makeState();
    const played = card({ effects: [cardEffect.damage("physical", 2)] });
    const currentEnemy = {
      ...state.currentEnemy,
      traits: [...state.currentEnemy.traits, ...enemyWith("second-wind").traits],
    };
    const result = playBattleCardResolved(
      { ...state, currentEnemy, enemyHealth: 51, hand: [played] },
      played.id,
      0,
    ).state;
    expect(result.enemyHealth).toBeGreaterThan(51);
    expectBattleState(result, { playerHealth: 29, flags: { pendingCinderSkinReaction: false } });
  });

  it("drains a saved Cinder Skin reaction once without triggering Reactive", () => {
    const state = makeState();
    const defended = withBattleState(state, { playerStatuses: { block: 1 }, gearEffects: { stunOnBlockDepleted: 1 } });
    const queued = damageEnemyHealth(defended, 1).state;
    const resumed = normalizePersistedBattleState(queued);
    expect(resumed.flags.pendingCinderSkinReaction).toBe(true);
    const resolved = resolvePendingBattleReactions({ ...resumed, rng: state.rng }, []);
    expectBattleState(resolved, {
      playerHealth: 30,
      enemyHealth: 99,
      playerStatuses: { block: 0 },
      flags: { pendingCinderSkinReaction: false },
    });
    expect(resolvePendingBattleReactions(resolved, [])).toBe(resolved);
  });

  it("does not retaliate against a lethal card", () => {
    const state = makeState();
    const result = playBattleCardResolved(
      { ...state, enemyHealth: 1, roomScalingMultiplier: 2 },
      state.hand[0]!.id,
      0,
    ).state;
    expectBattleState(result, { enemyHealth: 0, playerHealth: 30, flags: { cinderSkinUsedThisTurn: false } });
  });
});

it("encounter trait health threshold shares the original crossing between Second Wind and Aegis, and fires each only once", () => {
  const state = patchBattleState({
    battleMetrics: { enemyAttackActions: 0, enemyAbilityActivations: {} },
    enemyHealth: 9,
    enemyMaxHealth: 20,
    currentEnemy: enemyWith("second-wind", "divine-aegis"),
  });
  const result = processEncounterTraitHealthThreshold(10, state, []);
  expect(result.enemyHealth).toBeGreaterThan(10);
  expect(result.flags).toMatchObject({ secondWindTriggered: true, divineAegisTriggered: true });
  expect(result.enemyMitigation).toMatchObject({ armor: 2, block: 4 });
  expect(result.battleMetrics?.enemyAbilityActivations).toEqual({ "second-wind": 1, "divine-aegis": 1 });
  expect(state.battleMetrics?.enemyAbilityActivations).toEqual({});
  const recrossed = processEncounterTraitHealthThreshold(result.enemyHealth, { ...result, enemyHealth: 9 }, []);
  expect(recrossed.enemyMitigation).toEqual(result.enemyMitigation);
  expect(recrossed.enemyHealth).toBe(9);
  expect(recrossed.battleMetrics?.enemyAbilityActivations).toEqual(result.battleMetrics?.enemyAbilityActivations);
  for (const enemyHealth of [0, 10, 11]) {
    const unchanged = { ...state, enemyHealth };
    expect(processEncounterTraitHealthThreshold(10, unchanged, [])).toBe(unchanged);
  }
});

it("skips zero mitigation changes, non-positive grants and unneeded threshold processing", () => {
  const state = patchBattleState({
    enemyHealth: 9,
    enemyMaxHealth: 20,
    currentEnemy: enemyWith("toxic"),
  });
  // Enemy without threshold traits returns unchanged state reference even when crossing 50%
  expect(processEncounterTraitHealthThreshold(10, state, [])).toBe(state);

  // When both flags are already triggered, threshold returns unchanged state reference immediately
  const triggeredState = patchBattleState({
    ...state,
    currentEnemy: enemyWith("second-wind", "divine-aegis"),
    flags: { ...state.flags, secondWindTriggered: true, divineAegisTriggered: true },
  });
  expect(processEncounterTraitHealthThreshold(10, triggeredState, [])).toBe(triggeredState);

  // Zero mitigation changes return the unchanged state reference.
  expect(addEnemyMitigation(state, "block", 0)).toBe(state);

  // Combat text mitigation with non-positive amount or defeated enemy does nothing
  const texts: CombatTextEvent[] = [];
  expect(addEnemyMitigationWithCombatText(state, "block", 0, texts)).toBe(state);
  expect(addEnemyMitigationWithCombatText(state, "block", -2, texts)).toBe(state);
  const defeatedState = { ...state, enemyHealth: 0 };
  expect(addEnemyMitigationWithCombatText(defeatedState, "block", 5, texts)).toBe(defeatedState);
  expect(texts).toEqual([]);
});

it("stops trait pulses when healing from Flesheater defeats Blood Countess", () => {
  const state = patchBattleState({
    ...playerHealth(10, 40),
    enemyHealth: 1,
    currentEnemy: {
      traits: ["blood-countess", "flesheater", "toxic"].map((id) => ({ id, title: "", description: "" })),
    },
    talentEffects: { cleanseBelowHealthPercent: 25 },
    trinketEffects: { sinEaterHealOnHarmfulStatusRemove: 6 },
  });
  const texts: CombatTextEvent[] = [];
  const result = processEncounterTraitActionDamage(state, texts);
  expectBattleState(result, { enemyHealth: 0, playerHealth: 15, playerStatuses: { poison: 0 } });
  // Profane Blood's fixed 3 Holy overkills a 1-Health Countess; audio must hear the real loss.
  expect(texts).toContainEqual(
    expect.objectContaining({ target: "enemy", kind: "damage", stat: "holy", amount: 3, healthLost: 1 }),
  );
});

it("Flesheater earns immediate Leech when Last Resort cleanses its Bleed and heals the hero", () => {
  const state = patchBattleState({
    ...playerHealth(10, 40),
    enemyHealth: 20,
    enemyMaxHealth: 40,
    currentEnemy: { traits: [{ id: "flesheater", title: "Flesheater", description: "" }] },
    talentEffects: { cleanseBelowHealthPercent: 25 },
    trinketEffects: { sinEaterHealOnHarmfulStatusRemove: 6 },
  });
  const result = processEncounterTraitActionDamage(state, []);
  expectBattleState(result, {
    playerHealth: 15,
    playerStatuses: { bleed: 0 },
    pendingEnemyBleedLeechHealing: 0,
    enemyHealth: 21,
  });
});
