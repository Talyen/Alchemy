import { CARD_TO_DECK_MOTION } from "@/lib/game-constants";
import { flyArtwork } from "./fly-artwork";

/** Lands a claimed or bought card in the View Deck button. Returns whether a copy took off. */
export function flyCardToDeck(source: Element | null): boolean {
  const deck = document.querySelector("[data-deck-inspect]");
  return flyArtwork(source, deck, {
    onLand: () =>
      deck?.querySelector("svg")?.animate(
        [
          { scale: "1", color: "var(--color-gold-pale)" },
          { scale: "1.4", color: "var(--color-gold-pale)", offset: 0.3 },
          { scale: "1", color: "inherit" },
        ],
        { duration: CARD_TO_DECK_MOTION.landMs, easing: "ease-out" },
      ),
  });
}
