import { chance, damage, playerStatus } from "../card-effects";
import type { BattleCard } from "../../types";
import * as assetRefs from "../../assets";
import { effectsCard } from "../card-builders";

export const consumableCards: BattleCard[] = [
  effectsCard("health-potion", [{ kind: "heal", amount: 8 }], { consume: true }),
  effectsCard(
    "mana-berries",
    [
      { kind: "restore-mana", amount: 1 },
      { kind: "draw-cards", amount: 1 },
    ],
    { consume: true },
  ),
  effectsCard("mana-crystals", [{ kind: "gain-max-mana", amount: 1 }], {
    art: assetRefs.manaCrystal,
    consume: true,
  }),
  effectsCard("mana-potion", [{ kind: "restore-mana", amount: 2 }], { consume: true }),
  effectsCard(
    "panacea-potion",
    [
      { kind: "remove-harmful-status", removeAll: true },
      { kind: "heal", amount: 2 },
    ],
    { consume: true },
  ),
  effectsCard("stoneskin-potion", [playerStatus("armor", 4)], {
    consume: true,
  }),
  effectsCard("acid-potion", [{ kind: "remove-enemy-armor", halve: true }, damage("poison", 2)], { consume: true }),
  effectsCard(
    "apple",
    [
      { kind: "heal", amount: 4 },
      { kind: "remove-harmful-status", amount: 1 },
    ],
    { consume: true },
  ),
  effectsCard("bread", [{ kind: "heal", amount: 6 }], { consume: true }),
  effectsCard(
    "luck-potion",
    [
      chance(
        0.5,
        [{ kind: "restore-mana", amount: 4 }],
        [chance(0.5, [{ kind: "gain-gold", amount: 4 }], [playerStatus("block", 4)])],
      ),
    ],
    { consume: true },
  ),
  effectsCard("wishing-potion", [{ kind: "wish", amount: 2 }], { consume: true }),
  effectsCard(
    "blood-offering",
    [
      { kind: "lose-health", amount: 1 },
      { kind: "draw-cards", amount: 2 },
      { kind: "restore-mana", amount: 1 },
    ],
    { consume: true },
  ),
  effectsCard("faustian-bargain", [
    { kind: "lose-health", amount: 1 },
    { kind: "restore-mana", amount: 1 },
    { kind: "wish", amount: 1 },
  ]),
  effectsCard("dark-pact", [damage("burn", 4), { kind: "lose-health", amount: 1 }, { kind: "wish", amount: 1 }]),
];
