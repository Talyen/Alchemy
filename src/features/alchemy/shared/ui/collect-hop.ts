import { playBattleEvent, playUISound } from "@/lib/audio";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { ITEM_HOP } from "@/lib/game-constants";
import { gearDefinitions, getAstralShineColors, type GearInstance, type GearRarity } from "@/lib/gear";

const PLAIN_COLOR = "#f2dfb0";

/** The item crouches, hops and settles where it stands, lit from within while it is in the air. */
function hop(frame: Element | null, rarity: GearRarity, color: string) {
  playUISound("itemCollect", { volume: 0.9 });
  // The button alone moves, so a tooltip anchored to its tile holds still.
  const item = frame?.querySelector("button");
  if (!(frame instanceof HTMLElement) || !item || shouldReduceMotion() || typeof item.animate !== "function") return;
  const { rise, glow, bright } = ITEM_HOP.rarity[rarity];
  const height = item.offsetHeight;
  const lit = `brightness(${bright}) drop-shadow(0 0 ${glow}px ${color})`;
  const dark = `brightness(1) drop-shadow(0 0 0 transparent)`;
  const pose = (y: number, x: number, scaleY: number, turn = 0) =>
    `translateY(${y * height}px) scale(${x}, ${scaleY}) rotate(${turn}deg)`;
  // Squash from the feet, or the item would sink into the shelf.
  item.style.transformOrigin = "50% 100%";
  frame.dataset.collecting = "true";
  const jump = item.animate(
    [
      { transform: pose(0, 1, 1), filter: dark, opacity: 1, offset: 0, easing: "ease-out" },
      {
        transform: pose(0, 1.05, 0.92),
        filter: dark,
        offset: 0.13,
        easing: "cubic-bezier(0.1, 0.7, 0.4, 1)",
      },
      {
        transform: pose(-rise, 0.98, 1.04, -2),
        filter: lit,
        offset: 0.42,
        easing: "cubic-bezier(0.6, 0, 0.9, 0.5)",
      },
      {
        transform: pose(0, 1.07, 0.9),
        filter: lit,
        offset: 0.64,
        easing: "cubic-bezier(0.2, 0.7, 0.4, 1)",
      },
      {
        transform: pose(-rise * 0.14, 0.99, 1.02),
        filter: dark,
        offset: 0.8,
        easing: "ease-in-out",
      },
      { transform: pose(0, 1, 1), filter: dark, offset: 1 },
    ],
    { duration: ITEM_HOP.durationMs },
  );
  jump.onfinish = jump.oncancel = () => {
    item.style.removeProperty("transform-origin");
    delete frame.dataset.collecting;
  };
  if (rarity !== "basic")
    playBattleEvent("hitWeight", {
      volume: rarity === "unique" ? 0.6 : 0.35,
      delay: (ITEM_HOP.durationMs * 0.64) / 1000,
      trackForCleanup: false,
    });
  if (rarity === "unique") playUISound("talentLevelUp", { volume: 0.7 });
}

export function hopGear(frame: Element | null, instance: GearInstance) {
  const rarity = gearDefinitions[instance.definitionId]?.rarity ?? "basic";
  hop(frame, rarity, (rarity === "basic" ? undefined : getAstralShineColors(instance)?.[0]) ?? PLAIN_COLOR);
}

export function hopTrinket(frame: Element | null, colors: readonly string[]) {
  hop(frame, "basic", colors[0] ?? PLAIN_COLOR);
}
