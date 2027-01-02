import { CARD_CEREMONY, CARD_FLIGHT_Z_INDEX } from "@/lib/game-constants";
import { clamp } from "@/lib/math";
import { BREW_SHADER, CORRUPTION_SHADER, TRANSMUTATION_SHADER } from "./card-effect-shaders";
import { createEffectStage, warmEffect, type EffectUniforms } from "./effect-stage";
import { shouldReduceMotion } from "./animation-prefs";

/**
 * Short reveals for a card that has already changed. Each one redraws the
 * artwork on a canvas above the page, so the committed result can mount beneath it
 * and appear when the reveal ends. Any press or key skips to that end.
 */
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CardPicture extends Box {
  image: HTMLImageElement;
  radius: number;
}

const span = (ms: number, from: number, to: number) => clamp((ms - from) / (to - from), 0, 1);
const easeOut = (t: number) => 1 - (1 - t) ** 3;
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const overshoot = (t: number) => 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
const mix = (from: number, to: number, t: number) => from + (to - from) * t;
const mixBox = (from: Box, to: Box, t: number): Box => ({
  x: mix(from.x, to.x, t),
  y: mix(from.y, to.y, t),
  width: mix(from.width, to.width, t),
  height: mix(from.height, to.height, t),
});

/** Where a card's artwork is now. The image stays drawable after its element unmounts. */
export function captureCardPicture(source: Element | null | undefined): CardPicture | null {
  const image = source instanceof HTMLImageElement ? source : source?.querySelector("img");
  if (!image || image.naturalWidth <= 0) return null;
  const rect = image.getBoundingClientRect();
  if (rect.width <= 0) return null;
  const frame = image.closest<HTMLElement>(".surface") ?? image;
  const stageScale = image.offsetWidth > 0 ? rect.width / image.offsetWidth : 1;
  return {
    image,
    x: rect.left + rect.width / 2,
    y: rect.top + rect.height / 2,
    width: rect.width,
    height: rect.height,
    radius: (parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0) * stageScale,
  };
}

export function captureCardPictures(container: Element | null): CardPicture[] {
  return Array.from(container?.querySelectorAll("img") ?? []).flatMap((image) => captureCardPicture(image) ?? []);
}

/** The strongest color in a picture, so each ingredient swirls in its own. */
export function pictureColor({ image }: CardPicture, fallback = "#f2dfb0"): string {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return fallback;
  // The subject sits in the middle; the background would otherwise win.
  const { naturalWidth: width, naturalHeight: height } = image;
  context.drawImage(image, width * 0.3, height * 0.35, width * 0.4, height * 0.4, 0, 0, size, size);
  const { data } = context.getImageData(0, 0, size, size);
  const total = [0, 0, 0];
  let weight = 0;
  for (let index = 0; index < data.length; index += 4) {
    const [red, green, blue] = [data[index]!, data[index + 1]!, data[index + 2]!];
    const strength = ((Math.max(red, green, blue) - Math.min(red, green, blue)) / 255) ** 3;
    total[0]! += red * strength;
    total[1]! += green * strength;
    total[2]! += blue * strength;
    weight += strength;
  }
  if (weight <= 0) return fallback;
  const peak = Math.max(...total) / weight;
  return `rgb(${total.map((sum) => Math.round(((sum / weight) * 245) / Math.max(1, peak))).join(" ")})`;
}

/** Accepts the two forms colors reach a reveal in: hex from the catalog and `rgb(r g b)` from artwork. */
export function colorChannels(color: string): number[] {
  const hex = /^#([0-9a-f]{6})$/iu.exec(color)?.[1];
  const channels = hex ? [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) : color.match(/\d+/gu)?.map(Number);
  return channels?.length === 3 ? channels.map((channel) => channel / 255) : [0.95, 0.85, 0.6];
}

const edges = ({ x, y, width, height }: Box) => [x, y, width, height];
const scaled = (box: Box, scale: number): Box => ({
  ...box,
  width: box.width * scale,
  height: box.height * scale,
});

const SHADERS = { corruption: CORRUPTION_SHADER, transmutation: TRANSMUTATION_SHADER, brew: BREW_SHADER } as const;

/** Readies a reveal while its screen is open, so it starts the moment the player confirms. */
export function warmCeremony(kind: keyof typeof SHADERS) {
  if (!shouldReduceMotion()) void warmEffect(SHADERS[kind]);
}

/** Cards that were not chosen fade where they stood, under the reveal. */
function fadeAway(pictures: readonly CardPicture[]) {
  for (const { image, x, y, width, height, radius } of pictures) {
    const copy = document.createElement("img");
    copy.src = image.currentSrc || image.src;
    copy.alt = "";
    copy.decoding = "sync";
    copy.setAttribute("aria-hidden", "true");
    copy.className = "card-to-deck-flight";
    copy.style.cssText = `left:${x - width / 2}px;top:${y - height / 2}px;width:${width}px;height:${height}px;border-radius:${radius}px;z-index:${CARD_FLIGHT_Z_INDEX}`;
    document.body.append(copy);
    const fade = copy.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, fill: "both" });
    fade.onfinish = fade.oncancel = () => copy.remove();
  }
}

function runCeremony({
  fragment,
  artwork,
  others = [],
  burstMs,
  endMs,
  frame,
  onBurst,
  onDone,
}: {
  fragment: string;
  artwork: Readonly<Record<string, HTMLImageElement>>;
  others?: readonly CardPicture[];
  burstMs: number;
  endMs: number;
  frame: (ms: number) => EffectUniforms;
  onBurst: () => void;
  onDone: () => void;
}): () => void {
  const canvas = document.createElement("canvas");
  const stage = shouldReduceMotion()
    ? null
    : createEffectStage(canvas, { fragment, width: window.innerWidth, height: window.innerHeight }, artwork);
  if (!stage) {
    onBurst();
    onDone();
    return () => {};
  }
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "card-ceremony";
  canvas.style.zIndex = String(CARD_FLIGHT_Z_INDEX);
  // The first draw also finishes building the shader, so the clock starts after it.
  const paint = (ms: number) =>
    stage.draw({
      uTime: ms / 1000,
      uSince: ms < burstMs ? -1 : (ms - burstMs) / 1000,
      ...frame(ms),
    });
  paint(0);
  document.body.append(canvas);
  fadeAway(others);
  const listeners = new AbortController();
  let request = 0;
  let burst = false;
  let ended = false;
  const remove = () => {
    canvas.remove();
    stage.dispose();
  };
  const stop = () => {
    if (ended) return false;
    ended = true;
    cancelAnimationFrame(request);
    listeners.abort();
    return true;
  };
  const finish = () => {
    if (!stop()) return;
    // A skipped reveal still answers with the sound of its result.
    if (!burst) onBurst();
    onDone();
    // The page paints the finished card first, so the copy never leaves a blank frame.
    requestAnimationFrame(() => requestAnimationFrame(remove));
  };
  const skip = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    // Still holding the key that confirmed is not a press to skip.
    if (event instanceof KeyboardEvent && event.repeat) return;
    finish();
  };
  const options = { capture: true, signal: listeners.signal };
  window.addEventListener("pointerdown", skip, options);
  window.addEventListener("keydown", skip, options);
  const start = performance.now();
  request = requestAnimationFrame(function step(now) {
    const ms = clamp(now - start, 0, endMs);
    if (!burst && ms >= burstMs) {
      burst = true;
      onBurst();
    }
    paint(ms);
    if (ms >= endMs) finish();
    else request = requestAnimationFrame(step);
  });
  return () => {
    if (stop()) remove();
  };
}

/** The altar takes the chosen card, rots it through, and hands back both versions. */
export function playCorruption({
  source,
  others,
  original,
  corrupted,
  ...callbacks
}: {
  source: CardPicture;
  others: readonly CardPicture[];
  /** Final places of the two cards on the result screen. */
  original: CardPicture;
  corrupted: CardPicture;
  onBurst: () => void;
  onDone: () => void;
}): () => void {
  const { centerMs, burstMs, splitMs, endMs } = CARD_CEREMONY.corruption;
  const center: Box = {
    ...scaled(original, CARD_CEREMONY.stageScale),
    x: (original.x + corrupted.x) / 2,
  };
  return runCeremony({
    ...callbacks,
    fragment: SHADERS.corruption,
    artwork: { uSource: source.image, uOriginal: original.image, uCorrupted: corrupted.image },
    others,
    burstMs,
    endMs,
    frame: (ms) => {
      const rot = span(ms, centerMs * 0.6, burstMs);
      const split = easeInOut(span(ms, splitMs, endMs));
      const settle = span(ms, burstMs, burstMs + 300);
      const before = ms < burstMs;
      const shake = before ? rot ** 2.5 * center.width * 0.012 : 0;
      const arrived = mixBox(source, center, easeInOut(span(ms, 0, centerMs)));
      // It draws in as it chars, then the changed card swells out of the ash.
      const box = before
        ? scaled(arrived, 1 - 0.07 * rot ** 3)
        : scaled(mixBox(center, corrupted, split), mix(0.93, 1, overshoot(settle)));
      return {
        uBox: [box.x + Math.sin(ms * 0.11) * shake, box.y + Math.sin(ms * 0.083 + 1) * shake, box.width, box.height],
        uLeft: edges(mixBox(center, original, split)),
        uTilt: before ? Math.sin(ms * 0.071) * rot ** 2.5 * 0.022 : 0,
        uRadius: original.radius * (box.width / original.width),
        uRot: rot,
        uSplit: split,
      };
    },
  });
}

/** The picture melts inside a lit seal and sets into the altered card. */
export function playTransmutation({
  source,
  preview,
  result,
  colors,
  ...callbacks
}: {
  source: CardPicture;
  preview: CardPicture | null;
  result: CardPicture;
  colors: readonly string[];
  onBurst: () => void;
  onDone: () => void;
}): () => void {
  const { centerMs, burstMs, endMs } = CARD_CEREMONY.transmutation;
  const [main = "#f2d8a0", second = main] = colors;
  return runCeremony({
    ...callbacks,
    fragment: SHADERS.transmutation,
    artwork: { uSource: source.image, uResult: result.image },
    others: preview ? [preview] : [],
    burstMs,
    endMs,
    frame: (ms) => {
      const melt = span(ms, centerMs, burstMs);
      const settle = span(ms, burstMs, burstMs + 320);
      const box = scaled(
        mixBox(source, result, easeInOut(span(ms, 0, centerMs))),
        1 + 0.07 * easeInOut(melt) * (1 - easeOut(settle)),
      );
      return {
        uBox: edges(box),
        uColorA: colorChannels(main),
        uColorB: colorChannels(second),
        uRadius: result.radius * (box.width / result.width),
        uSeal: easeOut(span(ms, centerMs * 0.5, centerMs + 360)),
        uMelt: melt,
      };
    },
  });
}

/** Ingredients pour into one turning flaskful that froths over and leaves the finished Potion. */
export function playBrew({
  sources,
  others,
  result,
  colors,
  ...callbacks
}: {
  sources: readonly [CardPicture] | readonly [CardPicture, CardPicture];
  others: readonly CardPicture[];
  result: CardPicture;
  /** One color per ingredient. */
  colors: readonly string[];
  onBurst: () => void;
  onDone: () => void;
}): () => void {
  const { gatherMs, burstMs, endMs } = CARD_CEREMONY.brew;
  const [first, second] = sources;
  const [main = "#f2d8a0", other = main] = colors;
  return runCeremony({
    ...callbacks,
    fragment: SHADERS.brew,
    artwork: { uFirst: first.image, uSecond: (second ?? first).image, uResult: result.image },
    others,
    burstMs,
    endMs,
    frame: (ms) => {
      const gather = easeInOut(span(ms, 0, gatherMs));
      const pull = span(ms, gatherMs * 0.5, burstMs);
      const spin = pull ** 2 * Math.PI * 2.2;
      const place = (picture: CardPicture, index: number) => {
        const angle = Math.PI * (1 + index) + spin;
        const reach = second ? result.width * 0.6 * (1 - pull ** 1.4) : 0;
        const orbit = scaled(result, 0.86 * (1 - 0.72 * pull ** 1.6));
        return mixBox(
          picture,
          {
            ...orbit,
            x: result.x + Math.cos(angle) * reach,
            y: result.y + Math.sin(angle) * reach,
          },
          gather,
        );
      };
      const settle = span(ms, burstMs, burstMs + 340);
      return {
        uBoxA: edges(place(first, 0)),
        uBoxB: edges(place(second ?? first, 1)),
        // Lengths stay relative to the finished card, which is what pops out.
        uBox: edges(ms < burstMs ? result : scaled(result, mix(0.66, 1, overshoot(settle)))),
        uColorA: colorChannels(main),
        uColorB: colorChannels(other),
        uTiltA: Math.sin(spin) * 0.3,
        uTiltB: Math.sin(spin) * -0.3,
        uRadius: result.radius,
        uPair: second ? 1 : 0,
        uPull: pull,
      };
    },
  });
}
