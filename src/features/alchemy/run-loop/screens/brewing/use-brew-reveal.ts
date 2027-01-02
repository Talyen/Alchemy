import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  captureCardPicture,
  captureCardPictures,
  pictureColor,
  playBrew,
  warmCeremony,
  type CardPicture,
} from "@/lib/animation/card-ceremony";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { playUISound } from "@/lib/audio";
import type { BrewOperation } from "@/lib/alchemist/brewing";
import type { BattleCard } from "@/lib/game-data";
import { useHoldEscapeDuringReveal } from "../../../shared/ui/dialogs/use-modal-escape-dismiss";

export interface BrewTakeoff {
  sources: readonly [CardPicture] | readonly [CardPicture, CardPicture];
  others: CardPicture[];
  colors: string[];
}

/** Where the ingredients are, read just before the brew replaces them. Distilling keeps its own comparison. */
export function captureBrew(operation: BrewOperation): BrewTakeoff | null {
  const panel = document.querySelector("[data-potion-preparation]");
  if (!panel || shouldReduceMotion() || operation.kind === "strengthen") return null;
  const all = captureCardPictures(panel);
  const pictures =
    operation.kind === "combine"
      ? Array.from(panel.querySelectorAll("[data-preparation-slot]")).flatMap((slot) => captureCardPicture(slot) ?? [])
      : all.slice(operation.offerIndex, operation.offerIndex + 1);
  const [first, second] = pictures;
  if (!first || (operation.kind === "combine" && !second)) return null;
  const sources = second ? ([first, second] as const) : ([first] as const);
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
  useEffect(() => warmCeremony("brew"), []);
  const revealing = takeoff !== null && result !== null && finished !== takeoff;
  useHoldEscapeDuringReveal(revealing);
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
      onBurst: () => playUISound("brewBurst"),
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
