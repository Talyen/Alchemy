import { getControlReactionBonus, getReactionSetupStacks } from "@/lib/battle/elemental-reaction-state";
import { scoreAvailableReactions } from "@/lib/battle/reaction-score";
import { describe, expect, it } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { applyCardEffects } from "@/lib/battle/effect-handlers";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { applyEnemyHealingWithCombatText } from "@/lib/battle/enemy-healing";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { resolveSecondaryAction } from "@/lib/battle/action-context";
import { projectEnemyDotDamage } from "@/lib/battle/dot-resolve";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { cardById, getEnemyAbilityCard, type DamageType } from "@/lib/game-data";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { withBattleState, regressionBattle, makeTestCard, type BattleStatePatch } from "../../fixtures/battle";
import type { BattleState, CombatTextEvent } from "@/lib/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeEffectCard } from "../../fixtures/cards";

function base(patch: BattleStatePatch = {}) {
  return regressionBattle({
    ...enemyHealth(200),
    ...playerHealth(200),
    appliesFightPacing: false,
    ...patch,
  });
}
function hit(state: BattleState, damageType: DamageType, texts: CombatTextEvent[] = [], amount = 4) {
  return applyCardEffects(state, makeEffectCard(cardEffect.damage(damageType, amount)), texts, {
    manaAtStart: state.mana,
    origin: "played-card",
  });
}
function reactions(texts: CombatTextEvent[]) {
  return texts.flatMap((event) => (event.kind === "notice" && event.signal === "reaction" ? [event.reactionId] : []));
}

describe("reaction finishers", () => {
  it("Shatter strips Block before mitigation, leaves Armor and Freeze intact, and spends readiness once", () => {
    const start = base({
      enemyCC: { freezeSkipTurns: 1 },
      reactions: { shatterDamage: 10 },
      enemyMitigation: { block: 100, armor: 2 },
    });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "physical", texts);
    expect(reactions(texts)).toEqual(["shatter"]);
    expectBattleState(result, {
      enemyMitigation: { block: 0 },
      enemyCC: { freezeSkipTurns: 1 },
      reactions: { shatterDamage: 0 },
      enemyHealth: 188,
    });
    expect(start.enemyMitigation.block).toBe(100);
  });

  it("requires enough current stacks, with no reverse Frostfire route", () => {
    expect(reactionsAfter(base({ enemyStatuses: { burn: 9, freeze: 100 } }), "freeze")).toEqual([]);
    expect(reactionsAfter(base({ enemyStatuses: { burn: 10, freeze: 100 } }), "freeze")).toEqual(["frostfire"]);
    expect(reactionsAfter(base({ enemyStatuses: { poison: 9, stun: 100 } }), "stun")).toEqual([]);
    expect(reactionsAfter(base({ enemyStatuses: { poison: 10, stun: 100 } }), "stun")).toEqual(["toxicShock"]);
    expect(reactionsAfter(base({ enemyStatuses: { poison: 15 } }), "burn")).toEqual([]);
    expect(reactionsAfter(base({ enemyStatuses: { poison: 16 } }), "burn")).toEqual(["venomflash"]);
    expect(
      reactionsAfter(
        base({ enemyCC: { freezeSkipTurns: 1 }, reactions: { frostfireDamage: 10 }, enemyStatuses: { burn: 40 } }),
        "burn",
      ),
    ).toEqual([]);
    expect(
      reactionsAfter(base({ enemyStatuses: { poison: 1 }, reactions: { naturalPoisonDamage: 40 } }), "burn"),
    ).toEqual([]);
  });

  it("judges elites and bosses as ordinary enemies for setup, but pays from their full Health", () => {
    const setup = (enemyType: "normal" | "elite" | "boss", health: number) => {
      const state = base({ ...enemyHealth(health), currentEnemy: { enemyType } });
      return [
        getReactionSetupStacks(state, "frostfire"),
        getReactionSetupStacks(state, "venomflash"),
        getControlReactionBonus(state),
      ];
    };
    expect(setup("normal", 60)).toEqual([3, 5, 8]);
    expect(setup("elite", 90)).toEqual([3, 5, 11]);
    expect(setup("boss", 150)).toEqual([3, 5, 19]);
    expect(setup("normal", 1)).toEqual([1, 1, 1]);
  });

  it("control bonuses do not shrink as the enemy loses Health", () => {
    const wounded = base({ ...enemyHealth(20, 200), enemyStatuses: { stun: 100 } });
    expect(hit(wounded, "stun").reactions.ruptureDamage).toBe(25);
  });

  it("Frostfire detonates all remaining Burn and strips all Armor without consuming Freeze", () => {
    const start = base({
      enemyStatuses: { burn: 40, freeze: 100 },
      enemyMitigation: { armor: 30 },
    });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "freeze", texts, 20);
    expect(reactions(texts)).toEqual(["frostfire"]);
    expectBattleState(result, { enemyStatuses: { burn: 0 }, enemyMitigation: { armor: 0 } });
    expect(result.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
  });

  it("Rupture detonates remaining Bleed, preserves Stun, and applies exactly half healing", () => {
    const start = base({
      enemyHealth: 150,
      enemyStatuses: { bleed: 24 },
      enemyCC: { stunSkipTurns: 1 },
      reactions: { ruptureDamage: 10 },
    });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "bleed", texts);
    expect(reactions(texts)).toEqual(["rupture"]);
    expectBattleState(result, {
      enemyStatuses: { bleed: 0 },
      enemyCC: { stunSkipTurns: 1 },
      reactions: { healingReductionTurns: 2 },
    });
    expect(
      applyEnemyHealingWithCombatText(result, 20, [], { skipFightPacing: true }).enemyHealth - result.enemyHealth,
    ).toBe(10);
  });

  it("Rupture needs no Bleed beforehand, detonates its own, and triggers once per Stun", () => {
    const start = base({ enemyCC: { stunSkipTurns: 1 }, reactions: { ruptureDamage: 10 } });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "bleed", texts);
    expect(reactions(texts)).toEqual(["rupture"]);
    expectBattleState(result, { enemyHealth: 182, enemyStatuses: { bleed: 0 }, reactions: { ruptureDamage: 0 } });
    expect(reactionsAfter(result, "bleed")).toEqual([]);
  });

  it("Consecration detonates any Bleed and grants Block equal to the Holy hit", () => {
    const start = base({ enemyStatuses: { bleed: 40 } });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "holy", texts);
    const damage = texts.reduce(
      (total, event) =>
        total +
        (event.kind === "damage" && event.reactionId === "consecration" ? (event.healthLost ?? event.amount) : 0),
      0,
    );
    expect(reactions(texts)).toEqual(["consecration"]);
    expect(damage).toBe(40);
    expectBattleState(result, { playerStatuses: { block: 4 }, enemyStatuses: { bleed: 0 } });
    expect(reactionsAfter(base({ enemyStatuses: { bleed: 1 } }), "holy")).toEqual(["consecration"]);
    expect(reactionsAfter(base(), "holy")).toEqual([]);
  });

  it("Venomflash includes every remaining Poison/Burn tick and purges one enemy benefit", () => {
    const start = base({ enemyStatuses: { poison: 32, thorns: 3 }, reactions: { naturalPoisonDamage: 20 } });
    const expectedPoison = projectEnemyDotDamage(start, "poison", "remaining-ticks");
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "burn", texts);
    expect(reactions(texts)).toEqual(["venomflash"]);
    expect(start.enemyHealth - result.enemyHealth).toBeGreaterThanOrEqual(expectedPoison + 5 + 4);
    expectBattleState(result, { enemyStatuses: { poison: 0, burn: 0, thorns: 0 } });
  });

  it("Bloodboil detonates Burn, keeps Bleed and heals the hero for the Bleed on the enemy", () => {
    const start = base({ ...playerHealth(100, 200), enemyStatuses: { burn: 16, bleed: 10 } });
    const burn = projectEnemyDotDamage(start, "burn", "remaining-ticks");
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "bleed", texts);
    expect(reactions(texts)).toEqual(["bloodboil"]);
    expectBattleState(result, {
      enemyHealth: 200 - 4 - burn,
      playerHealth: 114,
      enemyStatuses: { burn: 0, bleed: 14 },
    });
    expect(scoreAvailableReactions(makeEffectCard(cardEffect.damage("bleed", 4)), start)).toBe(burn + 14);
  });

  it("Bloodboil needs Burn worth 8% Health and a wounding Bleed hit, and yields to Rupture", () => {
    expect(reactionsAfter(base({ enemyStatuses: { burn: 15 } }), "bleed")).toEqual([]);
    expect(reactionsAfter(base({ enemyStatuses: { burn: 16 } }), "bleed")).toEqual(["bloodboil"]);
    expect(reactionsAfter(base({ enemyStatuses: { burn: 16 }, enemyMitigation: { block: 50 } }), "bleed")).toEqual([]);
    const stunned = base({
      enemyStatuses: { burn: 16 },
      enemyCC: { stunSkipTurns: 1 },
      reactions: { ruptureDamage: 10 },
    });
    expect(reactionsAfter(stunned, "bleed")).toEqual(["rupture"]);
  });

  it("Bloodboil heals the exact Bleed shown even when fight pacing scales other healing", () => {
    const start = base({
      ...playerHealth(100, 200),
      appliesFightPacing: true,
      enemyStatuses: { burn: 16, bleed: 10 },
    });
    const result = hit(start, "bleed");
    expect(result.playerHealth - 100).toBe(result.enemyStatuses.bleed);
  });

  it("Bloodboil still heals for Bleed that the same card detonates", () => {
    const start = base({ ...playerHealth(100, 200), enemyStatuses: { burn: 16, bleed: 10 } });
    const hemorrhage = makeEffectCard(cardEffect.damage("bleed", 4, { detonateAllBleed: true }));
    const texts: CombatTextEvent[] = [];
    const result = applyCardEffects(start, hemorrhage, texts, { manaAtStart: start.mana, origin: "played-card" });
    expect(reactions(texts)).toEqual(["bloodboil"]);
    expectBattleState(result, { playerHealth: 114, enemyStatuses: { burn: 0, bleed: 0 } });
    const burn = projectEnemyDotDamage(start, "burn", "remaining-ticks");
    expect(scoreAvailableReactions(hemorrhage, start)).toBe(burn + 14);
  });

  it("Consecration grants the exact hit shown even when fight pacing scales other Block", () => {
    const start = base({ ...playerHealth(60, 200), appliesFightPacing: true, enemyStatuses: { bleed: 10 } });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "holy", texts, 10);
    const holy = texts.find((event) => event.kind === "damage" && event.stat === "holy");
    expect(holy).toBeDefined();
    expect(result.playerStatuses.block).toBe(holy?.kind === "damage" ? (holy.healthLost ?? holy.amount) : 0);
    expect(result.playerStatuses.block).toBeGreaterThan(10);
  });

  it("limits a multi-hit card to one reaction and leaves unused ingredients available", () => {
    const start = base({
      enemyStatuses: { poison: 24, bleed: 24 },
      enemyCC: { freezeSkipTurns: 1 },
      reactions: { naturalPoisonDamage: 20, shatterDamage: 10 },
    });
    const texts: CombatTextEvent[] = [];
    const result = applyCardEffects(
      start,
      makeEffectCard(cardEffect.damage("holy", 4), cardEffect.damage("burn", 4), cardEffect.damage("physical", 4)),
      texts,
      { manaAtStart: start.mana, origin: "played-card" },
    );
    expect(reactions(texts)).toEqual(["consecration"]);
    expect(result.enemyStatuses.poison).toBe(24);
    expect(result.reactionSpent).toBeUndefined();
    expect(result.reactions.shatterDamage).toBe(10);
    const card = makeEffectCard(cardEffect.damage("holy", 4), cardEffect.damage("physical", 4));
    expect(scoreAvailableReactions(card, start)).toBe(28); // Bleed 24 plus Block 4.
  });

  it("lets a full-card repeat finish a reaction prepared by the first copy", () => {
    const card = makeTestCard({
      cost: 0,
      effects: [cardEffect.damage("holy", 4), cardEffect.damage("bleed", 20)],
    });
    const once = base({ hand: [card] });
    const twice = withBattleState(once, { flags: { playNextCardTwice: true } });
    expect(reactions(playBattleCardResolved(once, card.id, 0).combatTexts)).toEqual([]);
    expect(scoreAvailableReactions(card, once)).toBe(0);

    const repeated = playBattleCardResolved(twice, card.id, 0);
    expect(reactions(repeated.combatTexts)).toEqual(["consecration"]);
    expect(repeated.state.enemyStatuses.bleed).toBe(20);
    expect(scoreAvailableReactions(card, twice)).toBe(24); // Bleed 20 plus Block 4.
  });

  it("scheduled Poison ticks build Venomflash damage without releasing a reaction", () => {
    const texts: CombatTextEvent[] = [];
    const result = tickEnemyStatuses(base({ enemyStatuses: { poison: 20, burn: 40, bleed: 20 } }), texts);
    expect(reactions(texts)).toEqual([]);
    expect(result.reactions.naturalPoisonDamage).toBe(20);
  });

  it("Toxic Shock only releases on a fresh successful Stun and consumes Poison", () => {
    const start = base({ enemyStatuses: { poison: 24, stun: 100 }, reactions: { naturalPoisonDamage: 20 } });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "stun", texts, 20);
    expect(reactions(texts)).toEqual(["toxicShock"]);
    expectBattleState(result, { enemyStatuses: { poison: 0 }, reactions: { weakenNextAttack: true } });
    expect(result.enemyCC.stunSkipTurns).toBeGreaterThan(0);
    expect(reactionsAfter({ ...result, enemyHealth: 200 }, "stun")).toEqual([]);
  });

  it("Toxic Shock weakens every hit of the next actual attack and survives utility", () => {
    const start = base({ reactions: { weakenNextAttack: true } });
    const utility = {
      ...getEnemyAbilityCard("slash"),
      effects: [cardEffect.playerStatus("block", 1)],
    };
    const afterUtility = applyEnemyAbility(start, utility, []);
    expect(afterUtility.reactions.weakenNextAttack).toBe(true);
    const multiHit = {
      ...getEnemyAbilityCard("slash"),
      effects: [cardEffect.damage("physical", 10), cardEffect.damage("physical", 10)],
    };
    const normal = applyEnemyAbility(
      withBattleState(afterUtility, { reactions: { weakenNextAttack: false } }),
      multiHit,
      [],
    );
    const weakened = applyEnemyAbility(afterUtility, multiHit, []);
    expect(normal.playerHealth).toBe(180);
    expectBattleState(weakened, { playerHealth: 190, reactions: { weakenNextAttack: false } });
  });

  it("save/resume preserves paid readiness and pending debuffs without refreshing them", () => {
    const state = base({ reactions: { naturalPoisonDamage: 30, weakenNextAttack: true, healingReductionTurns: 2 } });
    const saved = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(state)));
    expect(saved.reactions).toMatchObject({
      naturalPoisonDamage: 30,
      weakenNextAttack: true,
      healingReductionTurns: 2,
    });
    expect(PersistedBattleStateSchema.parse({ ...state, reactions: {} }).reactions.weakenNextAttack).toBe(false);
  });

  it("secondary attacks cannot spend primary reaction readiness", () => {
    const start = base({ enemyCC: { freezeSkipTurns: 1 }, reactions: { shatterDamage: 10 } });
    const texts: CombatTextEvent[] = [];
    const result = resolveSecondaryAction(start, "repeat", (current) => hit(current, "physical", texts));
    expect(reactions(texts)).toEqual([]);
    expect(result.reactions.shatterDamage).toBe(10);
  });
});
it("Cold Snap releases Frostfire when doubling the buildup is what Freezes a Burning enemy", () => {
  const coldSnap = cardById["cold-snap"]!;
  const play = (burn: number) => {
    const texts: CombatTextEvent[] = [];
    const state = applyCardEffects(base({ enemyStatuses: { burn, freeze: 60 } }), coldSnap, texts, {
      manaAtStart: 3,
      origin: "played-card",
    });
    expect(state.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    return { state, released: reactions(texts) };
  };
  const burning = play(40);
  expect(burning.released).toEqual(["frostfire"]);
  expect(burning.state.enemyStatuses.burn).toBe(0);
  expect(play(9).released).toEqual([]);
});

function reactionsAfter(state: BattleState, type: DamageType) {
  const texts: CombatTextEvent[] = [];
  hit(state, type, texts);
  return reactions(texts);
}
