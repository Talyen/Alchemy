import { playBattleEvent, playUISound } from "@/lib/audio";
import { CARD_FLIGHT_Z_INDEX, ITEM_LANDING } from "@/lib/game-constants";
import { gearDefinitions, getAstralShineColors, type GearInstance, type GearRarity } from "@/lib/gear";
import { flyArtwork } from "./fly-artwork";

/** A ring and sparks thrown outward from the control an item landed in. */
function burst(target: Element, colors: readonly string[], rings: number, sparks: number, reach: number) {
  const rect = target.getBoundingClientRect();
  const layer = document.createElement("div");
  layer.className = "item-landing";
  layer.setAttribute("aria-hidden", "true");
  layer.style.cssText = `left:${rect.left + rect.width / 2}px;top:${rect.top + rect.height / 2}px;z-index:${CARD_FLIGHT_Z_INDEX}`;
  const color = (index: number) => colors[index % colors.length]!;
  for (let index = 0; index < rings; index++) {
    const ring = document.createElement("span");
    ring.className = "item-landing-ring";
    ring.style.borderColor = color(index);
    layer.append(ring);
    ring.animate(
      [
        { transform: "translate(-50%, -50%) scale(0.5)", opacity: 1 },
        { transform: `translate(-50%, -50%) scale(${(reach / 24) * (1 + index * 0.35)})`, opacity: 0 },
      ],
      { duration: ITEM_LANDING.burstMs, delay: index * 90, easing: "cubic-bezier(0.16, 0.8, 0.3, 1)", fill: "both" },
    );
  }
  for (let index = 0; index < sparks; index++) {
    const spark = document.createElement("span");
    spark.className = "item-landing-spark";
    spark.style.background = color(index);
    layer.append(spark);
    const angle = (index / sparks) * Math.PI * 2 + (index % 3) * 0.2;
    const distance = reach * (0.75 + (index % 4) * 0.22);
    spark.animate(
      [
        { transform: "translate(-50%, -50%) scale(1.3)", opacity: 1 },
        {
          transform: `translate(calc(-50% + ${Math.cos(angle) * distance}px), calc(-50% + ${Math.sin(angle) * distance}px)) scale(0.3)`,
          opacity: 0,
        },
      ],
      { duration: ITEM_LANDING.burstMs, easing: "cubic-bezier(0.14, 0.72, 0.4, 1)", fill: "both" },
    );
  }
  document.body.append(layer);
  window.setTimeout(() => layer.remove(), ITEM_LANDING.burstMs + rings * 90);
}

function land(target: Element, rarity: GearRarity, colors: readonly string[]) {
  const { rings, sparks, reach, pulse } = ITEM_LANDING.rarity[rarity];
  target.querySelector("svg")?.animate(
    [
      { scale: "1", color: colors[0]! },
      { scale: String(pulse), color: colors[0]!, offset: 0.3 },
      { scale: "1", color: "inherit" },
    ],
    { duration: ITEM_LANDING.pulseMs, easing: "ease-out" },
  );
  burst(target, colors, rings, sparks, reach);
  playUISound("gearMove", { volume: rarity === "basic" ? 0.7 : 1 });
  if (rarity !== "basic")
    playBattleEvent("hitWeight", { volume: rarity === "unique" ? 0.8 : 0.5, trackForCleanup: false });
  if (rarity === "unique") playUISound("bond", { volume: 0.8 });
}

const PLAIN_COLORS = ["#f2dfb0", "#d9b45b"] as const;

/** Lands Gear in the game menu, where the Armory is. Rarer Gear lands harder. */
export function flyGearToMenu(source: Element | null, instance: GearInstance): boolean {
  const menu = document.querySelector("[data-game-menu]");
  const rarity = gearDefinitions[instance.definitionId]?.rarity ?? "basic";
  const colors = (rarity === "basic" ? undefined : getAstralShineColors(instance)) ?? PLAIN_COLORS;
  return flyArtwork(source, menu, { turn: 14, onLand: () => menu && land(menu, rarity, colors) });
}

export function flyTrinketToMenu(source: Element | null, colors: readonly string[]): boolean {
  const menu = document.querySelector("[data-game-menu]");
  return flyArtwork(source, menu, {
    turn: 14,
    shadow: false,
    onLand: () => menu && land(menu, "basic", colors.length > 0 ? colors : PLAIN_COLORS),
  });
}
