import { damage, playerStatus } from "../card-effects";
import type { BattleCard } from "../../types";
import { effectsCard } from "../card-builders";

export const defenseCards: BattleCard[] = [
  effectsCard("molten-bulwark", [playerStatus("block", 3), damage("burn", 1)]),
  effectsCard("glacial-ward", [playerStatus("block", 3), damage("freeze", 1)]),
  effectsCard("spiked-shield", [playerStatus("block", 2), playerStatus("thorns", 2)]),
  effectsCard("golden-plate", [playerStatus("armor", 3), { kind: "gain-gold", amount: 3 }], { consume: true }),
  effectsCard("crystal-bulwark", [playerStatus("block", 0, { perManaCrystal: 1 }), playerStatus("armor", 1)]),
  effectsCard("shadowstep", [{ kind: "dodge-next-attack" }, { kind: "play-next-card-twice" }], {
    consume: true,
  }),
  effectsCard("feint", [
    { kind: "dodge-next-attack", probability: 0.5 },
    { kind: "draw-cards", amount: 1 },
  ]),

  effectsCard("mana-shield", [playerStatus("block", 1, { perManaCrystal: 1, addManaCrystalScaling: true })]),
  effectsCard(
    "prayer",
    [
      { kind: "wish", amount: 1 },
      { kind: "heal", amount: 3 },
    ],
    { consume: true },
  ),
  effectsCard("smelling-salts", [{ kind: "prevent-stun-or-freeze" }], { consume: true }),
  effectsCard("cold-snap", [damage("freeze", 1), { kind: "multiply-enemy-status", status: "freeze", factor: 2 }]),
  effectsCard("sunder", [{ kind: "remove-enemy-armor", halve: true }, damage("physical", 3)]),
  effectsCard("smite", [damage("holy", 2, { damageTypePool: ["holy", "burn"] })]),
  effectsCard("judgment", [damage("holy", 3, { damageTypePool: ["holy", "stun"] })]),
];
