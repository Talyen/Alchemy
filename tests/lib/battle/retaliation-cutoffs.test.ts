import { describe, expect, it } from "vitest";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { cardById, enemyById, getEnemyAbilityCard } from "@/lib/game-data";
import { regressionBattle, type BattleStatePatch } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";
function battle(patch: BattleStatePatch = {}) {
  return regressionBattle({
    ...playerHealth(1, 40),
    ...enemyHealth(100),
    deathsDoorUsed: true,
    currentEnemy: enemyById["fire-elemental"]!,
    ...patch,
  });
}
describe("retaliation cutoffs", () => {
  it("Saintfall settles its Holy retaliation before healing", () => {
    const initial = battle({
      playerStatuses: { block: 2 },
      gearEffects: { saintfallRetribution: 4 },
    });
    const out = resolveEnemyAttackHit(initial, { kind: "damage", damageType: "burn", amount: 2 }, [], {
      canDodge: false,
    }).state;
    expect(out.playerHealth).toBe(0);
  });
  it("Thorns settles retaliation before Spiteful healing and Venomspine damage", () => {
    const initial = battle({
      playerStatuses: { block: 1, thorns: 2 },
      gearEffects: { healOnFirstThornsDamageEachTurn: 4, poisonOnThornsDamage: 3 },
    });
    const out = applyEnemyAbility(initial, getEnemyAbilityCard("fireball"), []);
    expectBattleState(out, { playerHealth: 0, enemyStatuses: { poison: 0 } });
  });
  it("Wardbreaker settles Purging damage before the interrupted card hit", () => {
    const card = cardById.fireball!;
    const initial = battle({
      hand: [card],
      enemyHealth: 3,
      enemyMitigation: { armor: 1 },
      gearEffects: { attackPurgeOncePerTurn: 1, holyOnPurge: 1 },
    });
    const out = playBattleCardResolved(initial, card.id, 0).state;
    expectBattleState(out, { playerHealth: 0, enemyHealth: 2 });
  });
  it("a turn-start Emergency Wish settles before Gear regeneration", () => {
    const initial = battle({
      turn: 2,
      talentEffects: { burnOnWish: 1 },
      gearEffects: { healthPerTurn: 4 },
    });
    const out = advanceToPlayerTurn(initial, []);
    expectBattleState(out, { playerHealth: 0, enemyHealth: 99 });
  });
});
