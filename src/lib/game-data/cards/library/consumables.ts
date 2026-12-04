import {
  heal,
  restoreMana,
  drawCards,
  gainGold,
  wish,
  loseHealth,
  chance,
  damage,
  playerStatus,
} from "../card-effects";
import type { BattleCard } from "../../types";
import * as assetRefs from "../../assets";
import { effectsCard } from "../card-builders";

export const consumableCards: BattleCard[] = [
  effectsCard("health-potion", [heal(8)], { consume: true }),
  effectsCard("mana-berries", [restoreMana(1), drawCards(1)], { consume: true }),
  effectsCard("mana-crystals", [{ kind: "gain-max-mana", amount: 1 }], {
    art: assetRefs.manaCrystal,
    consume: true,
  }),
  effectsCard("mana-potion", [restoreMana(2)], { consume: true }),
  effectsCard("panacea-potion", [{ kind: "remove-harmful-status", removeAll: true }, heal(2)], { consume: true }),
  effectsCard("stoneskin-potion", [playerStatus("armor", 4)], {
    consume: true,
  }),
  effectsCard("acid-potion", [{ kind: "remove-enemy-armor", halve: true }, damage("poison", 2)], { consume: true }),
  effectsCard("apple", [heal(4), { kind: "remove-harmful-status", amount: 1 }], { consume: true }),
  effectsCard("bread", [heal(6)], { consume: true }),
  effectsCard(
    "luck-potion",
    [chance(0.5, [restoreMana(4)], [chance(0.5, [gainGold(4)], [playerStatus("block", 4)])])],
    { consume: true },
  ),
  effectsCard("wishing-potion", [wish(2)], { consume: true }),
  effectsCard("blood-offering", [loseHealth(1), drawCards(2), restoreMana(1)], { consume: true }),
  effectsCard("faustian-bargain", [loseHealth(1), restoreMana(1), wish(1)]),
  effectsCard("dark-pact", [damage("burn", 4), loseHealth(1), wish(1)]),
];
