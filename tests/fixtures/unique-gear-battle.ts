import type { BattleState } from "@/lib/battle/types";
import { type BattleCard, type DamageType } from "@/lib/game-data";
import { regressionBattle, makeTestCard, type BattleStatePatch } from "./battle";
import { playerHealth, enemyHealth, manaPool } from "./battle-resources";
import { playFromHand } from "./play-from-hand";

export function battle(patch: BattleStatePatch = {}): BattleState {
  return regressionBattle({
    ...enemyHealth(1000),
    ...playerHealth(100),
    ...manaPool(10),
    nextCardUid: 100,
    ...patch,
  });
}

export function attack(type: DamageType, extra: Partial<BattleCard> = {}): BattleCard {
  return makeTestCard({
    id: type,
    uid: 1,
    cost: 2,
    effects: [{ kind: "damage", damageType: type, amount: 10 }],
    ...extra,
  });
}

export function play(state: BattleState, card: BattleCard): BattleState {
  return playFromHand(state, card).state;
}
