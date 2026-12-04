import { enemyById } from "@/lib/game-data";
import { expect, it } from "vitest";
import { processEnemyTraits } from "@/lib/battle/enemy-turn-traits";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { patchBattleState } from "../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";

function judgment(overrides: Parameters<typeof patchBattleState>[0]) {
  const state = patchBattleState({
    turn: 2,
    currentEnemy: enemyById.seraph!,
    ...playerHealth(10, 40),
    ...enemyHealth(40),
    playerStatuses: { block: 1 },
    ...overrides,
  });
  const attack = resolveEnemyAttackHit(state, { kind: "damage", damageType: "holy", amount: 1 }, [], {
    canDodge: false,
  }).state;
  return { attack, pulse: processEnemyTraits(state, []) };
}

it("The Knight's Answer reserves its free Physical card for a blocked attack", () => {
  const { attack, pulse } = judgment({ gearEffects: { blockReadiesFreePhysical: 1 } });
  expect(attack.uniqueGear.knightsAnswerReady).toBe(true);
  expectBattleState(pulse, { playerStatuses: { block: 0 }, uniqueGear: { knightsAnswerReady: false } });
});

it("Vanguard's Crest keeps its Forge charge through ambient damage", () => {
  const { attack, pulse } = judgment({ trinketEffects: { vanguardCrestForgeOnBlockAbsorb: 1 } });
  expect(attack.playerStatuses.forge).toBe(1);
  expect([pulse.playerStatuses.forge, pulse.flags.vanguardCrestUsedThisTurn]).toEqual([0, false]);
});

it("Saintfall Plate retaliates and heals only against an attack", () => {
  const { attack, pulse } = judgment({
    gearEffects: { saintfallRetribution: 2 },
    talentEffects: { blockDepletedHeal: 1 },
  });
  expect([attack.enemyHealth, attack.playerHealth]).toEqual([38, 13]);
  expect([pulse.enemyHealth, pulse.playerHealth]).toEqual([40, 11]);
});

it("Reactive deals Stun only when an attack breaks Block", () => {
  const { attack, pulse } = judgment({ gearEffects: { stunOnBlockDepleted: 2 } });
  expect(attack.enemyHealth).toBe(38);
  expect(pulse.enemyHealth).toBe(40);
});

it("Counterplate retaliates only for Armor lost to an attack", () => {
  const { attack, pulse } = judgment({ gearEffects: { stunOnArmorLostToAttack: 2 }, playerStatuses: { armor: 2 } });
  expect([attack.playerStatuses.armor, attack.enemyHealth]).toEqual([1, 38]);
  expect([pulse.playerStatuses.armor, pulse.enemyHealth]).toEqual([1, 40]);
});

it("Spentward reduces attacks at zero Mana while ambient damage still lands", () => {
  const { attack, pulse } = judgment({
    mana: 0,
    gearEffects: { enemyAttackReductionWithoutMana: 1 },
    playerStatuses: { block: 0 },
  });
  expect(attack.playerHealth).toBe(10);
  expect(pulse.playerHealth).toBe(9);
});
