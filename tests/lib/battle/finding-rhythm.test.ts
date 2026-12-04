import { makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { defaultBattleState, applyPlayerCombatDamage } from "@/lib/battle";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { tryDodgeEnemyAttackPacket } from "@/lib/battle/dodge";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { processEnemyDamageEffect } from "@/lib/battle/enemy-attack-damage";
import { tickPlayerStatuses } from "@/lib/battle/status-ticks";
import { EFFECT_APPLY_BY_KIND } from "@/lib/battle/effect-handlers/registry";
import { dealSelfDamage } from "@/lib/battle/status-helpers";
import { withBattleState, dealDamage, incomingPhysical, makeTestCard } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";

function rhythmState() {
  return incomingPhysical({ rng: () => 0.99, talentEffects: { dodgeChanceOnHostileDamage: 5 } });
}

describe("Finding Rhythm", () => {
  it("gains 5 points for each hostile Health damage instance and carries it across turns", () => {
    const state = rhythmState();
    const first = applyEnemyAbility(state, makeDamageCard("physical", 8), []);
    const second = applyEnemyAbility(first, makeDamageCard("physical", 8), []);
    expect(first.dodgeChanceFromDamage).toBe(5);
    expect(second.dodgeChanceFromDamage).toBe(10);
    const nextTurn = endPlayerTurn(
      withBattleState(second, { currentEnemy: { abilityIds: ["block", "bash", "slash"] } }),
    ).state;
    expect(nextTurn.dodgeChanceFromDamage).toBe(15);
    expect(state.dodgeChanceFromDamage).toBe(0);
  });

  it("updates chance between packets and resets immediately when a later packet is Dodged", () => {
    const state = rhythmState();
    const result = applyEnemyAbility(
      {
        ...state,
        rng: () => 0.075,
      },
      makeDamageCard("physical", [1, 1, 1]),
      [],
    );
    expectBattleState(result, { playerDodgeCount: 1, dodgeChanceFromDamage: 5, playerHealth: 98 });
  });

  it("counts separate harmful status ticks and enemy pulses even though neither can be Dodged", () => {
    const state = rhythmState();
    const dotted = tickPlayerStatuses(withBattleState(state, { playerStatuses: { burn: 2, poison: 2, bleed: 2 } }), []);
    expectBattleState(dotted, { dodgeChanceFromDamage: 15, playerDodgeCount: 0 });
    const pulse = processEnemyDamageEffect(
      { ...dotted, rng: () => 0 },
      { kind: "damage", damageType: "holy", amount: 1 },
      [],
    );
    expectBattleState(pulse, { dodgeChanceFromDamage: 20, playerDodgeCount: 0 });
  });

  it("does not count Block, Armor, resistance, or flat reduction that fully prevents Health damage", () => {
    const state = rhythmState();
    for (const protectedState of [
      withBattleState(state, { playerStatuses: { block: 100 } }),
      withBattleState(state, { playerStatuses: { armor: 100 } }),
      withBattleState(state, { gearEffects: { resistPhysical: 100 } }),
      withBattleState(state, { talentEffects: { physicalDamageReduction: 100 } }),
    ]) {
      const result = applyEnemyAbility(protectedState, makeDamageCard("physical", 8), []);
      expectBattleState(result, { playerHealth: 100, dodgeChanceFromDamage: 0 });
    }
  });

  it("excludes self-damage", () => {
    const state = rhythmState();
    const damaged = dealSelfDamage(state, 5, "health", []).state;
    expectBattleState(damaged, { playerHealth: 95, dodgeChanceFromDamage: 0 });
    expect(applyPlayerCombatDamage(state, 5, "self").dodgeChanceFromDamage).toBe(0);
    const paid = EFFECT_APPLY_BY_KIND["lose-health"](state, makeTestCard(), { kind: "lose-health", amount: 5 }, 1, []);
    expectBattleState(paid, { playerHealth: 95, dodgeChanceFromDamage: 0 });
  });

  it("counts damage before Phoenix Feather recovery and Death's Door protection", () => {
    const state = rhythmState();
    const feather = applyPlayerCombatDamage(
      withBattleState(state, { playerHealth: 5, playerStatuses: { phoenixFeather: 1 } }),
      10,
      "hostile",
    );
    expectBattleState(feather, { playerHealth: 30, dodgeChanceFromDamage: 5 });
    const door = applyPlayerCombatDamage({ ...state, playerHealth: 1 }, 10, "hostile");
    expectBattleState(door, { playerHealth: 1, dodgeChanceFromDamage: 5 });
  });

  it("clears on victory or defeat", () => {
    const state = { ...rhythmState(), dodgeChanceFromDamage: 20, enemyHealth: 1 };
    const victory = dealDamage(state, makeDamageCard("physical", 5));
    expectBattleState(victory, { enemyHealth: 0, dodgeChanceFromDamage: 0 });
    const defeat = applyPlayerCombatDamage({ ...state, playerHealth: 1, deathsDoorUsed: true }, 10, "hostile");
    expectBattleState(defeat, { playerHealth: 0, dodgeChanceFromDamage: 0 });
  });

  it("has no separate stack cap, clears on Dodge, and starts each battle empty", () => {
    let state = rhythmState();
    for (let index = 0; index < 20; index++) state = applyPlayerCombatDamage(state, 1, "hostile");
    expect(state.dodgeChanceFromDamage).toBe(100);
    const dodged = tryDodgeEnemyAttackPacket({ ...state, rng: () => 0.74 }, [], true);
    expect(dodged.dodged).toBe(true);
    expect(dodged.state.dodgeChanceFromDamage).toBe(0);
    expect(defaultBattleState().dodgeChanceFromDamage).toBe(0);
    expect(defaultBattleState().playerDodgeCount).toBe(0);
  });
});
