import { damage, playerStatus, repeatOverTurns } from "../card-effects";
import type { BattleCard } from "../../types";
import { effectsCard } from "../card-builders";

export const expansionCards: BattleCard[] = [
  effectsCard("slow-fuse", [repeatOverTurns(1, [damage("burn", 4)])]),
  effectsCard("flash-freeze", [damage("freeze", 2, { doubleIfEnemyBurning: true })]),
  effectsCard("ice-pick", [
    { kind: "remove-enemy-armor", removeAll: true, ifEnemyFrozen: true },
    damage("physical", 2),
  ]),
  effectsCard("gut-punch", [damage("stun", 2, { reduceNextHitOnContact: 2 })]),
  effectsCard("poison-trap", [{ kind: "trap-enemy-attack", amount: 3 }]),
  effectsCard("fester", [{ kind: "preserve-enemy-poison" }]),
  effectsCard("purifying-light", [{ kind: "purge-enemy", amount: 1 }, damage("holy", 1)]),
  effectsCard("stand-firm", [{ kind: "keep-block" }, repeatOverTurns(1, [playerStatus("armor", 2)])]),
  effectsCard("forge-armor", [{ kind: "spend-card-resource", resource: "forge", amount: 1 }, playerStatus("armor", 3)]),
  effectsCard("thorn-volley", [
    { kind: "spend-card-resource", resource: "thorns", amount: 3 },
    damage("nature", 0, { damageFromThornsPaid: 2 }),
  ]),
  effectsCard("blood-brambles", [{ kind: "lose-health", amount: 1 }, playerStatus("thorns", 8)]),
  effectsCard("stitch-up", [{ kind: "heal-from-cleansed-bleed", amount: 1 }]),
  effectsCard("soothing-balm", [{ kind: "heal-after-damage", amount: 3 }]),
  effectsCard(
    "crack-crystal",
    [
      { kind: "spend-card-resource", resource: "crystal", amount: 1 },
      { kind: "restore-mana", amount: 3, allowOverflow: true },
    ],
    { consume: true },
  ),
  effectsCard("reserve", [
    { kind: "reserve-mana", amount: 2 },
    repeatOverTurns(1, [{ kind: "draw-cards", amount: 1 }]),
  ]),
  effectsCard("rekindle", [{ kind: "choose-discard-card", keyword: "burn" }]),
  effectsCard("smiths-kit", [playerStatus("armor", 1), { kind: "draw-keyword-card", keyword: "forge" }], {
    title: "Smith’s Kit",
  }),
  effectsCard("coin-offering", [
    { kind: "spend-card-resource", resource: "gold", amount: 2 },
    { kind: "wish", amount: 2 },
  ]),
  effectsCard("claim-bounty", [damage("physical", 3, { goldOnKill: 3 })]),
  effectsCard("pass-the-flame", [{ kind: "transfer-burn" }], { title: "Pass the Flame" }),
  effectsCard("hook-arrow", [{ kind: "remove-enemy-block", amount: 3 }, damage("physical", 2)], { tags: ["archery"] }),
  effectsCard("decoy", [{ kind: "dodge-next-attack" }], { consume: true }),
];
