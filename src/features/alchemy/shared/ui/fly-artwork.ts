import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { CARD_FLIGHT_Z_INDEX, CARD_TO_DECK_MOTION } from "@/lib/game-constants";

const FLIGHT_STEPS = 16;

/**
 * Lifts a copy of the artwork inside `source` and lands it on `target`. Cosmetic only:
 * the item is already owned, and the copy lives on the body so the outgoing screen can
 * fade beneath it. Returns whether a copy took off.
 */
export function flyArtwork(
  source: Element | null,
  target: Element | null,
  {
    fill = 0.6,
    turn = -14,
    fades = true,
    shadow = true,
    onLand,
  }: {
    /** Height on arrival, as a share of the target's. */
    fill?: number;
    turn?: number;
    /** Dissolves into a small control; otherwise the copy stays solid until the real one shows. */
    fades?: boolean;
    shadow?: boolean;
    onLand?: () => void;
  } = {},
): boolean {
  const artwork = source?.querySelector("img");
  if (!artwork || !target || shouldReduceMotion() || typeof artwork.animate !== "function") return false;
  const from = artwork.getBoundingClientRect();
  const to = target.getBoundingClientRect();
  if (from.width <= 0 || to.width <= 0) return false;

  // The copy sits outside the scaled stage, so carry over the corner size the player sees.
  const frame = artwork.closest(".surface") ?? artwork;
  const radius = parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0;
  const stageScale = artwork.offsetWidth > 0 ? from.width / artwork.offsetWidth : 1;

  const copy = document.createElement("img");
  copy.src = artwork.currentSrc || artwork.src;
  copy.alt = "";
  copy.setAttribute("aria-hidden", "true");
  copy.className = "card-to-deck-flight";
  copy.style.cssText = `left:${from.left}px;top:${from.top}px;width:${from.width}px;height:${from.height}px;border-radius:${radius * stageScale}px;z-index:${CARD_FLIGHT_Z_INDEX}`;
  if (!shadow) {
    copy.style.objectFit = getComputedStyle(artwork).objectFit;
    copy.style.boxShadow = "none";
  }
  document.body.append(copy);

  const { durationMs, liftScale, arcRatio } = CARD_TO_DECK_MOTION;
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const endScale = (to.height * fill) / from.height;
  const lift = 0.2;
  const keyframes: Keyframe[] = [{ transform: "none", opacity: 1, offset: 0, easing: "ease-out" }];
  for (let step = 0; step <= FLIGHT_STEPS; step++) {
    const t = step / FLIGHT_STEPS;
    // Accelerate away from the tile and arrive with speed, so the landing has weight.
    const progress = t * t * (1.6 - 0.6 * t);
    const rise = Math.sin(Math.PI * progress) * from.height * arcRatio;
    const scale = liftScale + (endScale - liftScale) * progress;
    keyframes.push({
      transform: `translate(${dx * progress}px, ${dy * progress - rise}px) scale(${scale}) rotate(${turn * progress}deg)`,
      opacity: fades && t > 0.9 ? 1 - (t - 0.9) * 6 : 1,
      offset: lift + (1 - lift) * t,
    });
  }
  const flight = copy.animate(keyframes, { duration: durationMs, fill: "both" });
  flight.oncancel = () => copy.remove();
  flight.onfinish = () => {
    copy.remove();
    onLand?.();
  };
  return true;
}
