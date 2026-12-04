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
import { getEnemyAbilityCard, type DamageType } from "@/lib/game-data";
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

  it("requires natural setup and a substantial current DoT pool, with no reverse Frostfire route", () => {
    const burning = base({ enemyStatuses: { burn: 40, freeze: 100 } });
    expect(reactionsAfter(burning, "freeze")).toEqual([]);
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

  it("Frostfire detonates all remaining Burn and strips all Armor without consuming Freeze", () => {
    const start = base({
      enemyStatuses: { burn: 40, freeze: 100 },
      enemyMitigation: { armor: 30 },
      reactions: { naturalBurnDamage: 20 },
    });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "freeze", texts, 20);
    expect(reactions(texts)).toEqual(["frostfire"]);
    expectBattleState(result, { enemyStatuses: { burn: 0 }, enemyMitigation: { armor: 0 } });
    expect(result.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expect(result.reactions.naturalBurnDamage).toBe(0);
  });

  it("Rupture detonates remaining Bleed, preserves Stun, and applies exactly half healing", () => {
    const start = base({
      enemyHealth: 150,
      enemyStatuses: { bleed: 24 },
      enemyCC: { stunSkipTurns: 1 },
      reactions: { naturalBleedDamage: 20, ruptureDamage: 10 },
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

  it("Consecration grants 25% of actual combined reaction damage as Hero Block", () => {
    const start = base({ enemyStatuses: { bleed: 40 }, reactions: { naturalBleedDamage: 20 } });
    const texts: CombatTextEvent[] = [];
    const result = hit(start, "holy", texts);
    const damage = texts.reduce(
      (total, event) =>
        total +
        (event.kind === "damage" && event.reactionId === "consecration" ? (event.healthLost ?? event.amount) : 0),
      0,
    );
    expect(reactions(texts)).toEqual(["consecration"]);
    expect(damage).toBe(45);
    expectBattleState(result, { playerStatuses: { block: 11 }, enemyStatuses: { bleed: 0 } });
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

  it("limits a multi-hit card to one reaction and leaves unused ingredients available", () => {
    const start = base({
      enemyStatuses: { poison: 24, bleed: 24 },
      enemyCC: { freezeSkipTurns: 1 },
      reactions: { naturalPoisonDamage: 20, naturalBleedDamage: 20, shatterDamage: 10 },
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
    expect(scoreAvailableReactions(card, start)).toBe(29);
  });

  it("lets a full-card repeat finish a reaction prepared by the first copy", () => {
    const card = makeTestCard({
      cost: 0,
      effects: [cardEffect.damage("holy", 4), cardEffect.damage("bleed", 20)],
    });
    const once = base({ hand: [card], reactions: { naturalBleedDamage: 20 } });
    const twice = withBattleState(once, { flags: { playNextCardTwice: true } });
    expect(reactions(playBattleCardResolved(once, card.id, 0).combatTexts)).toEqual([]);
    expect(scoreAvailableReactions(card, once)).toBe(0);

    const repeated = playBattleCardResolved(twice, card.id, 0);
    expect(reactions(repeated.combatTexts)).toEqual(["consecration"]);
    expect(repeated.state.enemyStatuses.bleed).toBe(20);
    expect(scoreAvailableReactions(card, twice)).toBe(25);
  });

  it("scheduled ticks build Burn and Bleed preparation without releasing a reaction", () => {
    const texts: CombatTextEvent[] = [];
    const result = tickEnemyStatuses(base({ enemyStatuses: { burn: 40, bleed: 20 } }), texts);
    expect(reactions(texts)).toEqual([]);
    expect(result.reactions.naturalBurnDamage).toBeGreaterThan(0);
    expect(result.reactions.naturalBleedDamage).toBe(20);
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
    const legacy = PersistedBattleStateSchema.parse({
      ...state,
      enemyCC: { ...state.enemyCC, freezeSkipTurns: 1, stunSkipTurns: 1 },
      reactions: {
        shatterDamage: 0,
        frostfireDamage: 0,
        thunderclapDamage: 12,
        wildfireDamage: 5,
        wildfirePendingTickDamage: 3,
      },
    });
    expect(legacy.reactions).toMatchObject({
      ruptureDamage: 12,
      naturalBurnDamage: 13,
      shatterDamage: 0,
      frostfireDamage: 0,
    });
  });

  it("secondary attacks cannot spend primary reaction readiness", () => {
    const start = base({ enemyCC: { freezeSkipTurns: 1 }, reactions: { shatterDamage: 10 } });
    const texts: CombatTextEvent[] = [];
    const result = resolveSecondaryAction(start, "repeat", (current) => hit(current, "physical", texts));
    expect(reactions(texts)).toEqual([]);
    expect(result.reactions.shatterDamage).toBe(10);
  });
});
function reactionsAfter(state: BattleState, type: DamageType) {
  const texts: CombatTextEvent[] = [];
  hit(state, type, texts);
  return reactions(texts);
}
