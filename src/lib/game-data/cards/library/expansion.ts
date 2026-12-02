import type { BattleCard } from "../../types";
import { effectsCard } from "../card-builders";

export const expansionCards: BattleCard[] = [
  effectsCard("slow-fuse", [
    { kind: "repeat-over-turns", remainingTurns: 1, effects: [{ kind: "damage", damageType: "burn", amount: 4 }] },
  ]),
  effectsCard("flash-freeze", [{ kind: "damage", damageType: "freeze", amount: 2, doubleIfEnemyBurning: true }]),
  effectsCard("ice-pick", [
    { kind: "remove-enemy-armor", removeAll: true, ifEnemyFrozen: true },
    { kind: "damage", damageType: "physical", amount: 2 },
  ]),
  effectsCard("gut-punch", [{ kind: "damage", damageType: "stun", amount: 2, reduceNextHitOnContact: 2 }]),
  effectsCard("poison-trap", [{ kind: "trap-enemy-attack", amount: 3 }]),
  effectsCard("fester", [{ kind: "preserve-enemy-poison" }]),
  effectsCard("purifying-light", [
    { kind: "purge-enemy", amount: 1 },
    { kind: "damage", damageType: "holy", amount: 1 },
  ]),
  effectsCard("stand-firm", [
    { kind: "keep-block" },
    { kind: "repeat-over-turns", remainingTurns: 1, effects: [{ kind: "player-status", status: "armor", amount: 2 }] },
  ]),
  effectsCard("forge-armor", [
    { kind: "spend-card-resource", resource: "forge", amount: 1 },
    { kind: "player-status", status: "armor", amount: 3 },
  ]),
  effectsCard("thorn-volley", [
    { kind: "spend-card-resource", resource: "thorns", amount: 3 },
    { kind: "damage", damageType: "nature", amount: 0, damageFromThornsPaid: 2 },
  ]),
  effectsCard("blood-brambles", [
    { kind: "lose-health", amount: 1 },
    { kind: "player-status", status: "thorns", amount: 8 },
  ]),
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
    { kind: "repeat-over-turns", remainingTurns: 1, effects: [{ kind: "draw-cards", amount: 1 }] },
  ]),
  effectsCard("rekindle", [{ kind: "choose-discard-card", keyword: "burn" }]),
  effectsCard(
    "smiths-kit",
    [
      { kind: "player-status", status: "armor", amount: 1 },
      { kind: "draw-keyword-card", keyword: "forge" },
    ],
    { title: "Smith’s Kit" },
  ),
  effectsCard("coin-offering", [
    { kind: "spend-card-resource", resource: "gold", amount: 2 },
    { kind: "wish", amount: 2 },
  ]),
  effectsCard("claim-bounty", [{ kind: "damage", damageType: "physical", amount: 3, goldOnKill: 3 }]),
  effectsCard("pass-the-flame", [{ kind: "transfer-burn" }], { title: "Pass the Flame" }),
  effectsCard(
    "hook-arrow",
    [
      { kind: "remove-enemy-block", amount: 3 },
      { kind: "damage", damageType: "physical", amount: 2 },
    ],
    { tags: ["archery"] },
  ),
  effectsCard("decoy", [{ kind: "dodge-next-attack", companionFollows: true }]),
];
