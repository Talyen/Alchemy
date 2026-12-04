import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { applyCardEffects } from "@/lib/battle";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { companionLibrary } from "@/lib/game-data";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { applyDodgeTalentStatuses } from "@/lib/battle/dodge-talent-rewards";
import { prepareTalentCardPlay } from "@/lib/battle/talent-card-play";
import { applyCrowdControlTriggerBonuses } from "@/lib/battle/bonus-effects";
import { processEncounterTraitHealthThreshold } from "@/lib/battle/encounter-trait-health-threshold";
import type { CombatTextEvent } from "@/lib/battle/types";
import { MAX_HAND_SIZE } from "@/lib/game-constants";
import { makeTestCard, regressionBattle } from "../../fixtures/battle";
import { statusText, damageText } from "../../fixtures/combat-text";
import { expectCombatText, expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, manaPool } from "../../fixtures/battle-resources";

describe("combat feedback regressions", () => {
  it("retains secondary intent for the turn-start Bear's genuine Stunned notice and reward", () => {
    const state = regressionBattle({
      activeCompanion: companionLibrary.bear,
      ...enemyHealth(10),
      enemyStatuses: { stun: 9 },
      gearEffects: { blockOnStun: 6 },
    });
    const texts: CombatTextEvent[] = [];
    const result = processCompanionTurnStart(state, texts);
    expect(result.enemyCC.stunSkipTurns).toBeGreaterThan(0);
    expectCombatText(texts, {
      kind: "notice",
      stat: "stun",
      text: "Stunned",
      feedback: "secondary",
      companionActionId: 1,
    });
    expectCombatText(texts, {
      kind: "status",
      stat: "block",
      amount: 6,
      feedback: "secondary",
      companionActionId: 1,
    });
  });
  it("keeps Bonded Briar Shield's Block primary without borrowing the commanded Bear's impact", () => {
    const card = makeEffectCard(cardEffect.playerStatus("block", 2), cardEffect.playerStatus("thorns", 4), {
      kind: "companion-action",
      amount: 1,
    });
    const state = regressionBattle({ hand: [card], activeCompanion: companionLibrary.bear });
    const before = structuredClone({ ...state, rng: undefined });
    const result = playBattleCardResolved(state, card.id, 0);
    expectCombatText(result.combatTexts, { kind: "status", stat: "block", amount: 2, feedback: "primary" });
    expectCombatText(result.combatTexts, { kind: "status", stat: "thorns", amount: 4, feedback: "secondary" });
    expectCombatText(result.combatTexts, {
      kind: "damage",
      stat: "stun",
      amount: 1,
      companionActionId: 1,
      feedback: "primary",
    });
    expect(result.state.playerStatuses).toMatchObject({ block: 2, thorns: 4 });
    expect(result.state.enemyHealth).toBe(state.enemyHealth - 1);
    expect({ ...state, rng: undefined }).toEqual(before);
  });

  it("acknowledges a capped Mana restoration without inventing a resource gain or damage impact", () => {
    const state = regressionBattle({ ...manaPool(3) });
    const texts: CombatTextEvent[] = [];
    const result = applyCardEffects(state, makeEffectCard(cardEffect.restoreMana(2)), texts);
    expect(result.mana).toBe(3);
    expect(texts).toEqual([statusText("player", "mana", 0, { impact: false })]);
  });

  it("acknowledges an ineffective attack on the enemy without claiming a hit", () => {
    const state = regressionBattle();
    const texts: CombatTextEvent[] = [];
    const result = applyCardEffects(state, makeDamageCard("physical", 0), texts);
    expect(result.enemyHealth).toBe(state.enemyHealth);
    expect(texts).toEqual([damageText("enemy", "physical", 0, { impact: false })]);
  });
  it("Tailwind reports cards actually received, including draws queued behind a full hand", () => {
    const state = regressionBattle({
      hand: Array.from({ length: MAX_HAND_SIZE }, () => makeTestCard()),
      deck: [makeTestCard()],
      talentEffects: { drawOnDodge: 2 },
    });
    const texts: CombatTextEvent[] = [];
    const result = applyDodgeTalentStatuses(state, texts);
    expect(result.pendingHandCards).toHaveLength(1);
    expect(texts).toContainEqual(statusText("player", "draw", 1));
    const emptyTexts: CombatTextEvent[] = [];
    applyDodgeTalentStatuses({ ...result, deck: [] }, emptyTexts);
    expect(emptyTexts).toEqual([]);
  });

  it("Dodge cleansing distinguishes full cleanses from partial stack removal", () => {
    const state = regressionBattle({
      playerStatuses: { burn: 1, poison: 2, stun: 2 },
      talentEffects: { cleanseStacksOnDodge: 1, cleanseCcOnDodge: true },
    });
    const texts: CombatTextEvent[] = [];
    const result = applyDodgeTalentStatuses(state, texts);
    expect(result.playerStatuses).toMatchObject({ burn: 0, poison: 1, stun: 0 });
    expect(texts).toEqual([
      { target: "player", kind: "notice", stat: "stun", signal: "cleanse", text: "" },
      { target: "player", kind: "notice", stat: "burn", signal: "cleanse", text: "" },
      damageText("player", "poison", 1, { impact: false }),
    ]);
  });

  it("Armor Siphon reports the enemy's exact Armor loss independently of the hero's gain bonuses", () => {
    const state = regressionBattle({
      enemyMitigation: { armor: 1 },
      talentEffects: { armorStealOnLeechCard: 2 },
    });
    const texts: CombatTextEvent[] = [];
    const result = prepareTalentCardPlay(state, makeTestCard({ tags: ["leech"] }), texts);
    expectBattleState(result, { enemyMitigation: { armor: 0 }, playerStatuses: { armor: 1 } });
    expect(texts).toContainEqual(damageText("enemy", "armor", 1, { impact: false }));
  });

  it("Icebound and Brittle Armor report the defenses removed, without damage impacts or empty removals", () => {
    const state = regressionBattle({ enemyMitigation: { armor: 3, block: 4 } });
    const texts: CombatTextEvent[] = [];
    const result = applyCrowdControlTriggerBonuses(state, { stripArmor: true, stripBlock: true }, texts);
    expect(result.enemyMitigation).toMatchObject({ armor: 0, block: 0 });
    expect(texts).toEqual([
      damageText("enemy", "armor", 3, { impact: false }),
      damageText("enemy", "block", 4, { impact: false }),
    ]);
    const emptyTexts: CombatTextEvent[] = [];
    applyCrowdControlTriggerBonuses(result, { stripArmor: true, stripBlock: true }, emptyTexts);
    expect(emptyTexts).toEqual([]);
  });

  it("Divine Aegis activates on a surviving threshold crossing, but not on a lethal hit", () => {
    const state = regressionBattle({
      ...enemyHealth(0, 100),
      currentEnemy: { traits: [{ id: "divine-aegis", title: "Divine Aegis", description: "" }] },
    });
    const texts: CombatTextEvent[] = [];
    const result = processEncounterTraitHealthThreshold(60, state, texts);
    expect(result.enemyMitigation).toEqual(state.enemyMitigation);
    expect(result.flags.divineAegisTriggered).toBe(false);
    expect(texts).toEqual([]);
    const surviving = processEncounterTraitHealthThreshold(60, { ...state, enemyHealth: 50 }, []);
    expect(surviving.flags.divineAegisTriggered).toBe(true);
    expect(surviving.enemyMitigation).toMatchObject({ armor: 2, block: 4 });
  });

  it("does not dispatch follow-up burn hit when burnOnDodgeBurning is 0 against burning enemy", () => {
    const state = regressionBattle({
      enemyStatuses: { burn: 5 },
      talentEffects: { burnOnDodgeBurning: 0 },
      enemyHealth: 50,
    });
    const combatTexts: CombatTextEvent[] = [];
    const next = applyDodgeTalentStatuses(state, combatTexts);

    const burnHit = combatTexts.find((t) => t.stat === "burn" && t.kind === "damage");
    expect(burnHit).toBeUndefined();
    expect(next.enemyHealth).toBe(50);
  });

  it("dispatches follow-up burn hit when burnOnDodgeBurning > 0 against burning enemy", () => {
    const state = regressionBattle({
      enemyStatuses: { burn: 5 },
      talentEffects: { burnOnDodgeBurning: 3 },
      enemyHealth: 50,
    });
    const combatTexts: CombatTextEvent[] = [];
    const next = applyDodgeTalentStatuses(state, combatTexts);

    const burnHit = combatTexts.find((t) => t.stat === "burn" && t.kind === "damage");
    expect(burnHit).toBeDefined();
    expect(next.enemyHealth).toBeLessThan(50);
  });
});
