import { describe, expect, it, vi } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { applyTurnStartPurge } from "@/lib/battle/enemy-purge";
import { processEncounterTraitActionDamage } from "@/lib/battle/encounter-trait-events";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { addForgeToPlayer } from "@/lib/battle/player-rewards";
import { cardById } from "@/lib/game-data";
import type { CombatTextEvent } from "@/lib/battle/types";
import { withBattleState, regressionBattle } from "../../fixtures/battle";
import { expectCombatText } from "../../helpers/battle-assertions";
import { multiplyText, damageText } from "../../fixtures/combat-text";

describe("visible Gear and encounter procs", () => {
  it("shows the Burn transferred to the enemy by Pass the Flame", () => {
    const card = cardById["pass-the-flame"]!;
    const state = regressionBattle({ hand: [card], playerStatuses: { burn: 5 } });
    const hit = playBattleCardResolved(state, card.id, 0);
    expect(hit.state.playerStatuses.burn).toBe(0);
    expect(hit.state.enemyStatuses.burn).toBe(5);
    expectCombatText(hit.combatTexts, { target: "enemy", stat: "burn", amount: 5 });
  });

  it("preserves the next attack roll when Spellrending has nothing to Purge", () => {
    const card = cardById.slash!;
    const rng = vi.fn(() => 0.99).mockReturnValueOnce(0.01);
    const state = regressionBattle({ hand: [card], rng, gearEffects: { turnStartPurgeChance: 25 } });
    const next = applyTurnStartPurge(state, []);
    const hit = playBattleCardResolved(next, card.id, 0);
    expectCombatText(hit.combatTexts, { stat: "dodge", target: "enemy" });
  });

  it("Bladedance leaves the next roll intact when there are no cards to draw", () => {
    const rng = vi.fn(() => 0.99).mockReturnValueOnce(0.01);
    const card = cardById.slash!;
    const state = regressionBattle({
      hand: [card],
      deck: [],
      discard: [],
      rng,
      flags: { dodgeNextAttack: true },
      gearEffects: { dodgeDrawAndPlay: 1 },
    });
    const avoided = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 3 }, [], {
      canDodge: true,
    }).state;
    expect(avoided.playerHealth).toBe(state.playerHealth);
    expectCombatText(playBattleCardResolved(avoided, card.id, 0).combatTexts, { stat: "dodge", target: "enemy" });
  });

  it("shows the Block that absorbs a card hit even when no Health is lost", () => {
    const card = cardById.slash!;
    const state = regressionBattle({ hand: [card], enemyMitigation: { block: 20 } });
    const hit = playBattleCardResolved(state, card.id, 0);
    const spent = state.enemyMitigation.block - hit.state.enemyMitigation.block;
    expect(spent).toBeGreaterThan(0);
    expect(hit.state.enemyHealth).toBe(state.enemyHealth);
    expectCombatText(hit.combatTexts, damageText("enemy", "block", spent, { feedback: "primary" }));
    expect(hit.combatTexts).not.toContainEqual(expect.objectContaining({ stat: "physical", amount: 0 }));
  });

  it("shows armor stripped by Sundering Charm even if the hit is fully mitigated", () => {
    const card = cardById.slash!;
    const state = regressionBattle({
      hand: [card],
      enemyMitigation: { armor: 10 },
      trinketEffects: { sunderingArmorPiercing: 2 },
    });
    const hit = playBattleCardResolved(state, card.id, 0);
    expect(hit.state.enemyMitigation.armor).toBe(8);
    expectCombatText(hit.combatTexts, damageText("enemy", "armor", 2, { impact: false }));
  });

  it("shows the Freeze buildup Shatterbell spends on a blocked Stun hit", () => {
    const card = cardById.bash!;
    const state = regressionBattle({
      hand: [card],
      enemyStatuses: { freeze: 7 },
      enemyMitigation: { block: 30 },
      gearEffects: { stunSpendsFreezeBuildup: 1 },
    });
    const hit = playBattleCardResolved(state, card.id, 0);
    expect(hit.state.enemyStatuses.freeze).toBe(3);
    expectCombatText(hit.combatTexts, damageText("enemy", "freeze", 4, { impact: false }));
  });

  it.each([0, 1])("preserves the next Dodge roll when Flay cannot halve %i Armor", (armor) => {
    const card = cardById.hemorrhage!;
    const followUp = cardById.slash!;
    const nextHit = (chance: number) => {
      const rng = vi
        .fn(() => 0.91)
        .mockReturnValueOnce(0.91)
        .mockReturnValueOnce(0.91)
        .mockReturnValueOnce(0.01);
      const state = regressionBattle({
        hand: [card, followUp],
        rng,
        enemyMitigation: { armor },
        talentEffects: { bleedHalveArmorChance: chance },
      });
      const hit = playBattleCardResolved(state, card.id, 0);
      expect(hit.state.enemyHealth).toBeLessThan(state.enemyHealth);
      return playBattleCardResolved(hit.state, followUp.id, 0).combatTexts;
    };
    const baseline = nextHit(0);
    expect(baseline).toContainEqual(expect.objectContaining({ stat: "dodge" }));
    expect(nextHit(20)).toEqual(baseline);
  });

  it("keeps the next battle roll when Corrosive has no enemy Armor to strip", () => {
    const card = cardById["poison-dagger"]!;
    const rollCount = (chance: number) => {
      const rng = vi.fn(() => 0.91);
      const state = regressionBattle({
        hand: [card],
        rng,
        enemyMitigation: { armor: 0 },
        gearEffects: { poisonArmorShredChance: chance },
      });
      const result = playBattleCardResolved(state, card.id, 0);
      expect(result.state.enemyStatuses.poison).toBeGreaterThan(0);
      return rng.mock.calls.length;
    };
    expect(rollCount(50)).toBe(rollCount(0));
  });

  it("shows Bloodglass Lancet applying Bleed when Blood Brambles costs Health", () => {
    const card = cardById["blood-brambles"]!;
    const state = regressionBattle({ hand: [card], trinketEffects: { bleedOnCardHealthCost: 1 } });
    const { state: next, combatTexts } = playBattleCardResolved(state, card.id, 0);
    expect(next.enemyStatuses.bleed).toBe(1);
    expectCombatText(combatTexts, multiplyText("enemy", "bleed", 1));
  });

  it("reports Bloodletting's extra Bleed separately from its Physical hit", () => {
    const card = cardById.slash!;
    const state = regressionBattle({ hand: [card], gearEffects: { physicalBleedChance: 100 } });
    const { state: next, combatTexts } = playBattleCardResolved(state, card.id, 0);
    expect(next.enemyStatuses.bleed).toBeGreaterThan(0);
    expectCombatText(combatTexts, multiplyText("enemy", "bleed", next.enemyStatuses.bleed));
  });

  it("reports Corrosive's Armor removal in addition to normal Armor decay", () => {
    const card = cardById["acid-potion"]!;
    const state = regressionBattle({
      hand: [card],
      enemyMitigation: { armor: 10 },
      gearEffects: { poisonArmorShredChance: 100 },
    });
    const { state: next, combatTexts } = playBattleCardResolved(state, card.id, 0);
    expect(next.enemyMitigation.armor).toBe(3);
    expectCombatText(combatTexts, damageText("enemy", "armor", 5, { impact: false }));
    expectCombatText(combatTexts, damageText("enemy", "armor", 1, { impact: false }));
  });

  it("reports the Armor explicitly stripped by Caustic", () => {
    const state = regressionBattle({
      playerStatuses: { armor: 4 },
      currentEnemy: { traits: [{ id: "caustic", title: "Caustic", description: "" }] },
    });
    const texts: CombatTextEvent[] = [];
    const next = processEncounterTraitActionDamage(state, texts);
    expect(next.playerStatuses.armor).toBe(2);
    expectCombatText(texts, damageText("player", "armor", 1, { impact: false }));
  });

  it("shows when Forge arms Everkeen, without repeating an already armed cue", () => {
    const texts: CombatTextEvent[] = [];
    const state = regressionBattle({ gearEffects: { forgeReadiesPhysicalRepeat: 1 } });
    const next = addForgeToPlayer(state, 1, texts);
    expect(next.uniqueGear.everkeenReady).toBe(true);
    const notice = {
      target: "player",
      kind: "notice",
      stat: "playNextCardTwice",
      text: "Everkeen Ready",
      signal: "prepared",
    };
    expect(texts).toContainEqual(notice);
    const again: CombatTextEvent[] = [];
    addForgeToPlayer(next, 1, again);
    expect(again).not.toContainEqual(notice);
  });

  it("shows when a Dodge arms Viper's Courtesy, without repeating an already armed cue", () => {
    const state = regressionBattle({ flags: { dodgeNextAttack: true }, gearEffects: { dodgeReadiesVenomousHit: 1 } });
    const texts: CombatTextEvent[] = [];
    const next = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 2 }, texts, {
      canDodge: true,
    }).state;
    expect(next.uniqueGear.viperReady).toBe(true);
    const notice = {
      target: "player",
      kind: "notice",
      stat: "poison",
      text: "Viper’s Courtesy Ready",
      signal: "prepared",
    };
    expect(texts).toContainEqual(notice);
    const again: CombatTextEvent[] = [];
    resolveEnemyAttackHit(
      withBattleState(next, { flags: { dodgeNextAttack: true } }),
      { kind: "damage", damageType: "physical", amount: 2 },
      again,
      { canDodge: true },
    );
    expect(again).not.toContainEqual(notice);
  });
});
