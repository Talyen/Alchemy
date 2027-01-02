import { describe, expect, it } from "vitest";
import { getReadyReaction } from "@/lib/battle";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import type { BattleCardEffect } from "@/lib/game-data";
import { regressionBattle, type BattleStatePatch } from "../../fixtures/battle";
import { enemyHealth, manaPool, playerHealth } from "../../fixtures/battle-resources";
import { makeTestCard } from "../../fixtures/cards";

const frozen: BattleStatePatch = { enemyCC: { freezeSkipTurns: 1 }, reactions: { shatterDamage: 10 } };
const slash = cardEffect.damage("physical", 4);

function battle(effects: BattleCardEffect[], patch: BattleStatePatch = {}) {
  return regressionBattle({
    ...enemyHealth(200),
    ...playerHealth(200),
    ...manaPool(3),
    appliesFightPacing: false,
    turnPhase: "player",
    hand: [makeTestCard({ id: "probe", uid: 1, cost: 1, effects })],
    ...patch,
  });
}

describe("getReadyReaction", () => {
  it.each([
    ["shatter", cardEffect.damage("physical", 4), frozen],
    ["frostfire", cardEffect.damage("freeze", 4), { enemyStatuses: { burn: 40, freeze: 100 } }],
    ["rupture", cardEffect.damage("bleed", 4), { enemyCC: { stunSkipTurns: 1 }, reactions: { ruptureDamage: 10 } }],
    ["toxicShock", cardEffect.damage("stun", 4), { enemyStatuses: { poison: 40, stun: 100 } }],
    ["consecration", cardEffect.damage("holy", 4), { enemyStatuses: { bleed: 5 } }],
    ["venomflash", cardEffect.damage("burn", 4), { enemyStatuses: { poison: 40 } }],
    ["bloodboil", cardEffect.damage("bleed", 4), { enemyStatuses: { burn: 40 } }],
  ] as const)("finds %s and agrees with the live play", (id, effect, patch) => {
    const state = battle([effect], patch);
    const before = structuredClone(state.enemyStatuses);
    expect(getReadyReaction(state, 0)).toBe(id);
    expect(state.enemyStatuses).toEqual(before);
    expect(playBattleCardResolved(state, "probe", 0).combatTexts).toContainEqual(
      expect.objectContaining({ signal: "reaction", reactionId: id }),
    );
  });

  it("stays quiet without the setup, the Mana, the player's turn or a living enemy", () => {
    expect(getReadyReaction(battle([slash]), 0)).toBeUndefined();
    expect(getReadyReaction(battle([slash], { ...frozen, mana: 0 }), 0)).toBeUndefined();
    expect(getReadyReaction(battle([slash], { ...frozen, turnPhase: "enemy" }), 0)).toBeUndefined();
    expect(getReadyReaction(battle([slash], { ...frozen, enemyHealth: 0 }), 0, { allowAfterEnemyDefeat: true })).toBe(
      undefined,
    );
    expect(getReadyReaction(battle([slash], frozen), 3)).toBeUndefined();
  });

  it("requires every random outcome to react with the same reaction", () => {
    const chance = (failureEffects: BattleCardEffect[]): BattleCardEffect => ({
      kind: "chance",
      probability: 0.5,
      successEffects: [slash],
      failureEffects,
    });
    expect(getReadyReaction(battle([chance([])], frozen), 0)).toBeUndefined();
    expect(getReadyReaction(battle([chance([cardEffect.damage("physical", 9)])], frozen), 0)).toBe("shatter");
    expect(
      getReadyReaction(
        battle([chance([cardEffect.damage("burn", 4)])], { ...frozen, enemyStatuses: { poison: 40 } }),
        0,
      ),
    ).toBeUndefined();
  });

  it("never reveals a draw, but keeps a reaction that happens first", () => {
    const deck = [makeTestCard({ id: "next", uid: 9, effects: [slash] })];
    expect(getReadyReaction(battle([cardEffect.drawCards(1), slash], { ...frozen, deck }), 0)).toBeUndefined();
    expect(getReadyReaction(battle([slash, cardEffect.drawCards(1)], { ...frozen, deck }), 0)).toBe("shatter");
  });
});
