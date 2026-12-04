import { describe, expect, it } from "vitest";
import { canPlayCard } from "@/lib/battle/card-play";
import { applyCardEffects } from "@/lib/battle/effect-handlers";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";
import { makeEffectCard } from "../../fixtures/cards";

describe("effect resolution boundaries", () => {
  it.each(["stun", "freeze"] as const)("activates self-inflicted %s before accepting another card", (damageType) => {
    const followUp = makeTestCard({ id: "follow-up", cost: 0 });
    const state = patchBattleState({ ...playerHealth(30), hand: [followUp] });
    const card = makeEffectCard({ kind: "self-damage", damageType, amount: 15 });
    const next = applyCardEffects(state, card, []);
    expect(next.playerHealth).toBe(15);
    expect(next.playerCC[damageType === "stun" ? "stunSkipTurns" : "freezeSkipTurns"]).toBe(1);
    expect(next.playerStatuses[damageType]).toBe(0);
    expect(canPlayCard(next, followUp, 0)).toBe(false);
  });

  it("does not grant Thorns when taking Thorns self-damage", () => {
    const state = patchBattleState({ ...playerHealth(30) });
    const card = makeEffectCard({ kind: "self-damage", damageType: "thorns", amount: 5 });
    const next = applyCardEffects(state, card, []);
    expect(next.playerHealth).toBe(25);
    expect(next.playerStatuses).toEqual(state.playerStatuses);
  });

  it.each(["haste", "phoenixFeather"] as const)("keeps %s duration fixed under Potion potency", (status) => {
    const card = makeTestCard({
      id: "mixed-potion-duration",
      consume: true,
      effects: [cardEffect.playerStatus(status, 1)],
    });
    const next = applyCardEffects(patchBattleState({ talentEffects: { potionPotency: 2 } }), card, []);
    expect(next.playerStatuses[status]).toBe(1);
  });

  it("scales fixed Potion Armor removal while preserving Armor-halving rules", () => {
    const state = patchBattleState({ enemyMitigation: { armor: 10 }, talentEffects: { potionPotency: 2 } });
    const card = makeTestCard({
      id: "acid-potion",
      consume: true,
      effects: [{ kind: "remove-enemy-armor", amount: 3 }],
    });
    expect(applyCardEffects(state, card, []).enemyMitigation.armor).toBe(4);
    expect(
      applyCardEffects(state, { ...card, effects: [{ kind: "remove-enemy-armor", halve: true }] }, []).enemyMitigation
        .armor,
    ).toBe(5);
  });

  it("settles fatal Counterplate retaliation before the next effect inside an enemy Chance branch", () => {
    const state = regressionBattle({
      ...playerHealth(3, 30),
      playerStatuses: { armor: 1 },
      deathsDoorUsed: true,
      ...enemyHealth(90, 100),
      roomScalingMultiplier: 4,
      currentEnemy: { traits: [{ id: "cinder-skin", title: "Cinder Skin", description: "" }] },
      gearEffects: { stunOnArmorLostToAttack: 2 },
    });
    const card = makeEffectCard({
      kind: "chance",
      probability: 1,
      successEffects: [{ kind: "remove-enemy-armor", removeAll: true }, cardEffect.heal(20)],
      failureEffects: [],
    });
    const next = applyEnemyAbility(state, card, []);
    expectBattleState(next, { playerHealth: 0, enemyHealth: 88 });
  });
});
