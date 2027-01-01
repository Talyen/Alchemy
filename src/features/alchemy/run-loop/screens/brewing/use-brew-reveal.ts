import { useLayoutEffect, useRef, useState } from "react";

import {
  captureCardPicture,
  captureCardPictures,
  pictureColor,
  playBrew,
  type CardPicture,
} from "@/lib/animation/card-ceremony";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { playUISound } from "@/lib/audio";
import type { BrewOperation } from "@/lib/alchemist/brewing";
import type { BattleCard } from "@/lib/game-data";

export interface BrewTakeoff {
  sources: CardPicture[];
  others: CardPicture[];
  colors: string[];
}

/** Where the ingredients are, read just before the brew replaces them. Distilling keeps its own comparison. */
export function captureBrew(operation: BrewOperation): BrewTakeoff | null {
  const panel = document.querySelector("[data-potion-preparation]");
  if (!panel || shouldReduceMotion() || operation.kind === "strengthen") return null;
  const all = captureCardPictures(panel);
  const sources =
    operation.kind === "combine"
      ? Array.from(panel.querySelectorAll("[data-preparation-slot]")).flatMap((slot) => captureCardPicture(slot) ?? [])
      : all.slice(operation.offerIndex, operation.offerIndex + 1);
  if (sources.length !== (operation.kind === "combine" ? 2 : 1)) return null;
  return {
    sources,
    others: all.filter((picture) => !sources.some((source) => source.image === picture.image)),
    colors: sources.map((source) => pictureColor(source)),
  };
}

/** Plays the brew into the finished Potion's place. Everything else waits for it. */
export function useBrewReveal(takeoff: BrewTakeoff | null, result: BattleCard | null) {
  const ref = useRef<HTMLDivElement>(null);
  const [finished, setFinished] = useState<BrewTakeoff | null>(null);
  const revealing = takeoff !== null && result !== null && finished !== takeoff;
  useLayoutEffect(() => {
    if (!revealing || !takeoff || !result) return;
    const picture = captureCardPicture(ref.current);
    if (!picture) {
      setFinished(takeoff);
      return;
    }
    return playBrew({
      sources: takeoff.sources,
      others: takeoff.others,
      result: picture,
      colors: takeoff.colors,
      onBurst: () => playUISound("bond", { volume: 0.7, rate: 1.2 }),
      onDone: () => setFinished(takeoff),
    });
  }, [revealing, takeoff, result]);
  return {
    ref,
    revealing,
    card: revealing ? ("running" as const) : undefined,
    rest: takeoff ? (revealing ? ("running" as const) : ("done" as const)) : undefined,
  };
}
