import type { ReviewManifest } from "./core.mjs";

function timeline(id: string, title: string, ...cues: Array<[seconds: number, mapping: string]>) {
  return {
    id,
    title,
    note: "Illustrative listening timeline; not a recording or exact reproduction of game timing. Current mode omits unused/silent registrations.",
    steps: cues.map(([at, mapping]) => ({ at, mapping })),
  };
}

export const sequences: ReviewManifest["sequences"] = [
  timeline("slash", "Card play → impact", [0, "card:slash"], [0.28, "enemyHit"]),
  timeline("ice", "Frostbolt → impact → Frozen", [0, "card:frostbolt"], [0.3, "enemyHit"], [0.65, "freezeProc"]),
  timeline("block", "Block → absorb a hit", [0, "card:block"], [1.2, "blockAbsorb"]),
  timeline(
    "turn",
    "End Turn → enemy hit → new hand",
    [0, "endTurn"],
    [0.8, "card:slash"],
    [1.1, "playerHit"],
    [1.8, "drawTransfer"],
    [2, "drawTransfer"],
    [2.2, "drawTransfer"],
  ),
  timeline("purchase", "Browse → purchase → leave", [0, "shop-select"], [0.7, "shopBuy"], [2, "navigate"]),
  timeline("craft", "Recipe → craft → equip", [0, "craft-select"], [0.8, "craft"], [2, "gearMove"]),
  timeline("rewards", "Victory → Gold → claim reward", [0, "victory"], [1.2, "gainGold"], [4.5, "reward-claim"]),
  timeline("brew", "Select ingredient → brew Potion", [0, "transmute-select"], [0.8, "camp-brew"]),
];
