import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { CARD_FLIGHT_Z_INDEX, CARD_TO_DECK_MOTION } from "@/lib/game-constants";

const FLIGHT_STEPS = 16;

/**
 * Lifts a copy of the card artwork inside `source` and lands it in the View Deck
 * button. Cosmetic only: the card is already owned, and the copy lives on the body
 * so the outgoing screen can fade beneath it. Returns whether a copy took off.
 */
export function flyCardToDeck(source: Element | null): boolean {
  const artwork = source?.querySelector("img");
  const deck = document.querySelector<HTMLElement>("[data-deck-inspect]");
  if (!artwork || !deck || shouldReduceMotion() || typeof artwork.animate !== "function") return false;
  const from = artwork.getBoundingClientRect();
  const to = deck.getBoundingClientRect();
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
  document.body.append(copy);

  const { durationMs, liftScale, arcRatio, landMs } = CARD_TO_DECK_MOTION;
  const dx = to.left + to.width / 2 - (from.left + from.width / 2);
  const dy = to.top + to.height / 2 - (from.top + from.height / 2);
  const endScale = (to.height * 0.6) / from.height;
  const lift = 0.2;
  const keyframes: Keyframe[] = [{ transform: "none", opacity: 1, offset: 0, easing: "ease-out" }];
  for (let step = 0; step <= FLIGHT_STEPS; step++) {
    const t = step / FLIGHT_STEPS;
    // Accelerate away from the tile and arrive with speed, so the landing has weight.
    const progress = t * t * (1.6 - 0.6 * t);
    const rise = Math.sin(Math.PI * progress) * from.height * arcRatio;
    const scale = liftScale + (endScale - liftScale) * progress;
    keyframes.push({
      transform: `translate(${dx * progress}px, ${dy * progress - rise}px) scale(${scale}) rotate(${-14 * progress}deg)`,
      opacity: t > 0.9 ? 1 - (t - 0.9) * 6 : 1,
      offset: lift + (1 - lift) * t,
    });
  }
  const flight = copy.animate(keyframes, { duration: durationMs, fill: "both" });
  flight.oncancel = () => copy.remove();
  flight.onfinish = () => {
    copy.remove();
    deck.querySelector("svg")?.animate(
      [
        { scale: "1", color: "var(--color-gold-pale)" },
        { scale: "1.4", color: "var(--color-gold-pale)", offset: 0.3 },
        { scale: "1", color: "inherit" },
      ],
      { duration: landMs, easing: "ease-out" },
    );
  };
  return true;
}
