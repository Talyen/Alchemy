import { chance, damage } from "../card-effects";
import type { BattleCard } from "../../types";
import { effectsCard } from "../card-builders";

export const archeryCards: BattleCard[] = [
  effectsCard("fire-arrow", [damage("burn", 1)], { tags: ["archery"] }),
  effectsCard("ice-shot", [damage("freeze", 3, { damageTypeIfTargetFrozen: "freeze", amountIfTargetFrozen: 6 })], {
    tags: ["archery"],
  }),
  effectsCard("venom-arrow", [damage("poison", 2, { damageTypePool: ["poison", "physical"] })], { tags: ["archery"] }),
  effectsCard("serrated-arrowhead", [damage("bleed", 2)], { tags: ["archery"] }),
  effectsCard("concussive-shot", [damage("stun", 1), { kind: "halve-next-enemy-attack" }], { tags: ["archery"] }),
  effectsCard("lightning-arrow", [damage("nature", 3)], { tags: ["archery"] }),
  effectsCard("bounty-shot", [damage("physical", 2), chance(0.1, [{ kind: "gain-gold", amount: 4 }])], {
    tags: ["archery"],
  }),
  effectsCard("sap-arrow", [damage("nature", 2, { lifesteal: true })], { tags: ["archery"] }),
  effectsCard(
    "gamblers-shot",
    [{ kind: "random-damage", minAmount: 1, maxAmount: 4, damageTypePool: ["stun", "physical", "bleed"] }],
    { title: "Gambler's Shot", tags: ["archery"] },
  ),
  effectsCard("astral-arrow", [damage("holy", 4, { damageTypePool: ["freeze", "burn", "holy"] })], {
    consume: true,
    tags: ["archery"],
  }),
];
