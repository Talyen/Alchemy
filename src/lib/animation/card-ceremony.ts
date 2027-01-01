import { CARD_CEREMONY, CARD_FLIGHT_Z_INDEX } from "@/lib/game-constants";
import { clamp } from "@/lib/math";
import { resolveCanvasBackingScale } from "./canvas-lifecycle";
import { shouldReduceMotion } from "./animation-prefs";

/**
 * Short reveals for a card that has already changed. Each one draws copies of the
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

type Draw = (context: CanvasRenderingContext2D, ms: number) => void;

const TAU = Math.PI * 2;

export function hash(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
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

function cardPath(context: CanvasRenderingContext2D, width: number, height: number, radius: number) {
  context.beginPath();
  context.roundRect(-width / 2, -height / 2, width, height, radius);
}

/** Draws artwork centered on the current origin with the same cover crop as a card tile. */
function paintArt(context: CanvasRenderingContext2D, { image }: CardPicture, width: number, height: number) {
  const cover = Math.max(width / image.naturalWidth, height / image.naturalHeight);
  const cropWidth = width / cover;
  const cropHeight = height / cover;
  context.drawImage(
    image,
    (image.naturalWidth - cropWidth) / 2,
    (image.naturalHeight - cropHeight) / 2,
    cropWidth,
    cropHeight,
    -width / 2,
    -height / 2,
    width,
    height,
  );
}

function paintCard(
  context: CanvasRenderingContext2D,
  picture: CardPicture,
  box: Box,
  {
    alpha = 1,
    rotate = 0,
    scale = 1,
    after,
  }: { alpha?: number; rotate?: number; scale?: number; after?: () => void } = {},
) {
  if (alpha <= 0) return;
  context.save();
  context.globalAlpha = alpha;
  context.translate(box.x, box.y);
  context.rotate(rotate);
  context.scale(scale, scale);
  cardPath(context, box.width, box.height, picture.radius * (box.width / picture.width));
  context.clip();
  paintArt(context, picture, box.width, box.height);
  after?.();
  context.restore();
}

function paintGlow(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  color: string,
  alpha: number,
) {
  if (alpha <= 0 || radius <= 0) return;
  context.save();
  context.globalCompositeOperation = "lighter";
  context.globalAlpha = alpha;
  const light = context.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(1, "transparent");
  context.fillStyle = light;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  context.restore();
}

/** One card-shaped ring and a spray of sparks, for the instant a card becomes something new. */
function paintBurst(context: CanvasRenderingContext2D, box: Box, radius: number, t: number, colors: readonly string[]) {
  if (t <= 0 || t >= 1) return;
  const out = easeOut(t);
  context.save();
  context.globalCompositeOperation = "lighter";
  context.translate(box.x, box.y);
  context.globalAlpha = (1 - t) ** 1.6;
  context.strokeStyle = colors[0]!;
  context.lineWidth = box.width * 0.03 * (1 - t) + 1;
  const ring = 1 + out * 0.55;
  cardPath(context, box.width * ring, box.height * ring, radius * ring);
  context.stroke();
  for (let spark = 0; spark < CARD_CEREMONY.sparkCount; spark++) {
    const angle = hash(spark, 11) * TAU;
    const reach = box.width * (0.45 + (0.35 + hash(spark, 12) * 0.85) * out);
    context.globalAlpha = (1 - t) ** 1.3 * (0.5 + hash(spark, 13) * 0.5);
    context.fillStyle = hash(spark, 14) > 0.72 ? "#fff4df" : colors[spark % colors.length]!;
    context.beginPath();
    context.arc(
      Math.cos(angle) * reach,
      Math.sin(angle) * reach * 1.15 + box.height * 0.16 * t * t,
      box.width * (0.006 + 0.014 * hash(spark, 15)) * (1 - t * 0.6),
      0,
      TAU,
    );
    context.fill();
  }
  context.restore();
}

function runCeremony(
  durationMs: number,
  draw: Draw,
  onDone: () => void,
  beats: ReadonlyArray<readonly [number, () => void]> = [],
): () => void {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) {
    onDone();
    return () => {};
  }
  const width = window.innerWidth;
  const height = window.innerHeight;
  const density = resolveCanvasBackingScale(width, height);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "card-ceremony";
  canvas.style.zIndex = String(CARD_FLIGHT_Z_INDEX);
  document.body.append(canvas);
  const listeners = new AbortController();
  let frame = 0;
  let nextBeat = 0;
  let ended = false;
  const start = performance.now();
  const paint = (ms: number) => {
    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    draw(context, ms);
  };
  const stop = () => {
    if (ended) return false;
    ended = true;
    cancelAnimationFrame(frame);
    listeners.abort();
    return true;
  };
  const finish = () => {
    if (!stop()) return;
    onDone();
    // The page paints the finished card first, so the copy never leaves a blank frame.
    requestAnimationFrame(() => requestAnimationFrame(() => canvas.remove()));
  };
  const skip = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
    finish();
  };
  const options = { capture: true, signal: listeners.signal };
  window.addEventListener("pointerdown", skip, options);
  window.addEventListener("keydown", skip, options);
  paint(0);
  frame = requestAnimationFrame(function step(now) {
    const ms = Math.max(0, now - start);
    while (nextBeat < beats.length && ms >= beats[nextBeat]![0]) beats[nextBeat++]![1]();
    if (ms >= durationMs) {
      paint(durationMs);
      finish();
      return;
    }
    paint(ms);
    frame = requestAnimationFrame(step);
  });
  return () => {
    if (stop()) canvas.remove();
  };
}

const CRACKS = 9;
const crackAngle = (index: number) => ((index + (hash(index, 21) - 0.5) * 0.55) / CRACKS) * TAU;

function crackPoint(index: number, step: number, width: number, height: number) {
  const angle = crackAngle(index) + (step === 0 ? 0 : (hash(index * 7 + step, 22) - 0.5) * 0.42);
  // Six steps reach past the corner, so every crack runs off the card.
  const reach = (step / 6) * Math.hypot(width, height) * 0.56;
  return [Math.cos(angle) * reach, Math.sin(angle) * reach] as const;
}

function paintCracks(context: CanvasRenderingContext2D, width: number, height: number, growth: number) {
  context.lineJoin = "round";
  context.lineCap = "round";
  for (const [lineWidth, color] of [
    [0.05, "rgb(190 0 20 / 0.35)"],
    [0.02, "#ff2b2b"],
    [0.007, "#ffe3c4"],
  ] as const) {
    context.strokeStyle = color;
    context.lineWidth = width * lineWidth * (0.5 + growth * 0.7);
    for (let index = 0; index < CRACKS; index++) {
      const length = clamp(growth * 1.5 - hash(index, 23) * 0.5, 0, 1) * 6;
      if (length <= 0) continue;
      context.beginPath();
      context.moveTo(0, 0);
      for (let step = 1; step <= Math.ceil(length); step++) {
        const [fromX, fromY] = crackPoint(index, step - 1, width, height);
        const [toX, toY] = crackPoint(index, step, width, height);
        const part = Math.min(1, length - step + 1);
        context.lineTo(mix(fromX, toX, part), mix(fromY, toY, part));
      }
      context.stroke();
    }
  }
}

/** The old card breaks along its own cracks. */
function paintShards(context: CanvasRenderingContext2D, picture: CardPicture, box: Box, t: number) {
  if (t <= 0 || t >= 1) return;
  const out = easeOut(t);
  for (let index = 0; index < CRACKS; index++) {
    const middle = (crackAngle(index) + crackAngle(index + 1) + (index === CRACKS - 1 ? TAU : 0)) / 2;
    context.save();
    context.globalAlpha = (1 - t) ** 1.2;
    context.translate(
      box.x + Math.cos(middle) * box.width * 0.75 * out,
      box.y + Math.sin(middle) * box.height * 0.55 * out + box.height * 0.3 * t * t,
    );
    context.rotate((hash(index, 31) - 0.5) * 1.5 * out);
    context.scale(1 - t * 0.35, 1 - t * 0.35);
    context.beginPath();
    context.moveTo(0, 0);
    for (let step = 1; step <= 6; step++) context.lineTo(...crackPoint(index, step, box.width, box.height));
    const next = (index + 1) % CRACKS;
    for (let step = 6; step >= 1; step--) context.lineTo(...crackPoint(next, step, box.width, box.height));
    context.closePath();
    context.clip();
    cardPath(context, box.width, box.height, picture.radius);
    context.clip();
    paintArt(context, picture, box.width, box.height);
    context.fillStyle = `rgb(120 0 10 / ${0.5 * (1 - t)})`;
    context.fillRect(-box.width, -box.height, box.width * 2, box.height * 2);
    context.restore();
  }
}

/** The altar takes the chosen card, breaks it open, and hands back both versions. */
export function playCorruption({
  source,
  others,
  original,
  corrupted,
  onBurst,
  onDone,
}: {
  source: CardPicture;
  others: readonly CardPicture[];
  /** Final places of the two cards on the result screen. */
  original: CardPicture;
  corrupted: CardPicture;
  onBurst: () => void;
  onDone: () => void;
}): () => void {
  if (shouldReduceMotion()) {
    onDone();
    return () => {};
  }
  const { centerMs, burstMs, splitMs, endMs } = CARD_CEREMONY.corruption;
  const width = original.width * CARD_CEREMONY.stageScale;
  const center: Box = {
    x: (original.x + corrupted.x) / 2,
    y: original.y,
    width,
    height: width * (original.height / original.width),
  };
  return runCeremony(
    endMs,
    (context, ms) => {
      for (const other of others) paintCard(context, other, other, { alpha: 1 - span(ms, 0, 170) });
      const strain = span(ms, centerMs, burstMs);
      const split = easeInOut(span(ms, splitMs, endMs));
      paintGlow(
        context,
        center.x,
        center.y,
        center.width * (1.1 + strain * 0.7),
        "#c00018",
        (ms < burstMs ? strain * 0.6 : 0.85 * (1 - span(ms, burstMs, splitMs + 120))) * (1 - split),
      );
      if (ms < burstMs) {
        const box = mixBox(source, center, easeInOut(span(ms, 0, centerMs)));
        const shake = strain ** 2 * center.width * 0.024;
        const beat = Math.floor(ms / 28);
        const shaken = {
          ...box,
          x: box.x + (hash(beat, 41) - 0.5) * 2 * shake,
          y: box.y + (hash(beat, 42) - 0.5) * 2 * shake,
        };
        paintCard(context, source, shaken, {
          rotate: (hash(beat, 43) - 0.5) * strain ** 2 * 0.07,
          // A last breath inward before it breaks.
          scale: 1 - 0.05 * span(ms, burstMs - 90, burstMs),
          after: () => {
            context.fillStyle = `rgb(24 0 6 / ${strain * 0.5})`;
            context.fillRect(-box.width, -box.height, box.width * 2, box.height * 2);
            if (strain > 0) paintCracks(context, box.width, box.height, strain);
          },
        });
        return;
      }
      const settle = span(ms, burstMs, burstMs + 240);
      if (split > 0) paintCard(context, original, mixBox(center, original, split), { alpha: clamp(split * 3, 0, 1) });
      paintCard(context, corrupted, mixBox(center, corrupted, split), {
        scale: mix(1.14, 1, overshoot(settle)),
        after: () => {
          context.fillStyle = `rgb(255 236 224 / ${0.8 * (1 - span(ms, burstMs, burstMs + 170)) ** 1.5})`;
          context.fillRect(-center.width, -center.height, center.width * 2, center.height * 2);
        },
      });
      paintShards(context, source, center, span(ms, burstMs, burstMs + 420));
      paintBurst(context, center, original.radius * CARD_CEREMONY.stageScale, span(ms, burstMs, burstMs + 460), [
        "#ff3b30",
        "#ff7a2a",
        "#a80f2b",
      ]);
    },
    onDone,
    [[burstMs, onBurst]],
  );
}

const WAVE_ROWS = 48;

/** A wave of the new keyword's color climbs the card and leaves the altered card behind it. */
export function playTransmutation({
  source,
  preview,
  result,
  colors,
  onBurst,
  onDone,
}: {
  source: CardPicture;
  preview: CardPicture | null;
  result: CardPicture;
  colors: readonly string[];
  onBurst: () => void;
  onDone: () => void;
}): () => void {
  if (shouldReduceMotion()) {
    onDone();
    return () => {};
  }
  const { centerMs, waveEndMs, endMs } = CARD_CEREMONY.transmutation;
  const color = colors[0] ?? "#f2d8a0";
  return runCeremony(
    endMs,
    (context, ms) => {
      const arrive = easeInOut(span(ms, 0, centerMs));
      const wave = span(ms, centerMs, waveEndMs);
      const settle = span(ms, waveEndMs, waveEndMs + 300);
      const box = mixBox(source, result, arrive);
      const pop = ms < waveEndMs ? 1 + wave * 0.05 : 1.05 + Math.sin(settle * Math.PI) * 0.09 - settle * 0.05;
      paintGlow(
        context,
        box.x,
        box.y,
        box.width * (1 + wave * 0.5),
        color,
        ms < waveEndMs ? wave * 0.45 : 0.6 * (1 - settle),
      );
      if (preview && arrive < 1)
        paintCard(context, preview, mixBox(preview, result, arrive), { alpha: 0.9 * (1 - arrive) ** 1.5 });
      const front = (x: number) =>
        0.5 - wave * 1.24 + 0.12 + Math.sin(x * 9 + ms * 0.012) * 0.035 + Math.sin(x * 21 - ms * 0.019) * 0.018;
      context.save();
      context.translate(box.x, box.y);
      context.scale(pop, pop);
      cardPath(context, box.width, box.height, box.width * (result.radius / result.width));
      context.clip();
      paintArt(context, source, box.width, box.height);
      if (wave > 0) {
        const trace = (offset: number) => {
          context.beginPath();
          for (let step = 0; step <= WAVE_ROWS; step++) {
            const x = step / WAVE_ROWS - 0.5;
            const y = (front(x) + offset) * box.height;
            if (step === 0) context.moveTo(x * box.width, y);
            else context.lineTo(x * box.width, y);
          }
        };
        context.save();
        trace(0);
        context.lineTo(box.width / 2, box.height);
        context.lineTo(-box.width / 2, box.height);
        context.closePath();
        context.clip();
        paintArt(context, result, box.width, box.height);
        // The color is strongest at the wave and drains away below it.
        const wash = context.createLinearGradient(0, front(0) * box.height, 0, (front(0) + 0.55) * box.height);
        wash.addColorStop(0, color);
        wash.addColorStop(1, "transparent");
        context.globalAlpha = 0.6 * (1 - settle);
        context.fillStyle = wash;
        context.fillRect(-box.width, -box.height, box.width * 2, box.height * 2);
        context.restore();
        if (wave < 1) {
          context.globalCompositeOperation = "lighter";
          for (const [lineWidth, style, alpha] of [
            [0.1, color, 0.4],
            [0.04, color, 0.9],
            [0.014, "#fffaf0", 1],
          ] as const) {
            trace(0);
            context.globalAlpha = alpha;
            context.strokeStyle = style;
            context.lineWidth = box.width * lineWidth;
            context.stroke();
          }
        }
      }
      context.restore();
      if (wave > 0 && wave < 1) {
        context.save();
        context.globalCompositeOperation = "lighter";
        for (let spark = 0; spark < 26; spark++) {
          const age = (wave * 2.6 + hash(spark, 51)) % 1;
          const x = hash(spark, 52) - 0.5;
          context.globalAlpha = (1 - age) * 0.9;
          context.fillStyle = spark % 4 === 0 ? "#fff8ea" : colors[spark % colors.length]!;
          context.beginPath();
          context.arc(
            box.x + (x * 1.06 + (hash(spark, 53) - 0.5) * 0.16 * age) * box.width,
            box.y + (front(x) - age * 0.2) * box.height,
            box.width * 0.014 * (1 - age * 0.6),
            0,
            TAU,
          );
          context.fill();
        }
        context.restore();
      }
      paintBurst(context, box, result.radius, span(ms, waveEndMs, waveEndMs + 420), colors);
    },
    onDone,
    [[waveEndMs, onBurst]],
  );
}

/** Ingredients circle into one glowing drop, and the finished Potion pops out of it. */
export function playBrew({
  sources,
  others,
  result,
  colors,
  onBurst,
  onDone,
}: {
  sources: readonly CardPicture[];
  others: readonly CardPicture[];
  result: CardPicture;
  /** One color per ingredient, then the finished Potion's own colors. */
  colors: readonly string[];
  onBurst: () => void;
  onDone: () => void;
}): () => void {
  if (shouldReduceMotion() || sources.length === 0) {
    onDone();
    return () => {};
  }
  const { swirlMs, burstMs, endMs } = CARD_CEREMONY.brew;
  const orbit = result.width * 0.62;
  return runCeremony(
    endMs,
    (context, ms) => {
      for (const other of others) paintCard(context, other, other, { alpha: 1 - span(ms, 0, 170) });
      const gather = easeInOut(span(ms, 0, swirlMs));
      const swirl = span(ms, swirlMs * 0.55, burstMs);
      if (ms < burstMs) {
        const pull = swirl ** 1.7;
        const turn = swirl ** 1.9 * TAU * 1.6;
        // Streams of each ingredient's color wind in ahead of the cards.
        context.save();
        context.globalCompositeOperation = "lighter";
        for (let drop = 0; drop < 90; drop++) {
          const t = clamp(swirl * 1.5 - hash(drop, 61) * 0.5, 0, 1);
          if (t <= 0 || t >= 1) continue;
          const arm = drop % sources.length;
          const angle = Math.PI + (arm / sources.length) * TAU + turn - (1 - t) * 1.1 + hash(drop, 62) * 0.5;
          const reach = result.width * (0.15 + hash(drop, 63) * 0.85) * (1 - t) ** 0.7;
          context.globalAlpha = Math.sin(t * Math.PI) * 0.8;
          context.fillStyle = colors[arm % colors.length]!;
          context.beginPath();
          context.arc(
            result.x + Math.cos(angle) * reach,
            result.y + Math.sin(angle) * reach,
            result.width * (0.01 + 0.025 * hash(drop, 64)),
            0,
            TAU,
          );
          context.fill();
        }
        context.restore();
        sources.forEach((source, index) => {
          const angle = Math.PI + (index / sources.length) * TAU + turn;
          const radius = sources.length === 1 ? 0 : orbit * (1 - pull);
          const box = mixBox(
            source,
            {
              x: result.x + Math.cos(angle) * radius,
              y: result.y + Math.sin(angle) * radius,
              width: result.width * 0.82,
              height: result.height * 0.82,
            },
            gather,
          );
          paintCard(context, source, box, {
            scale: 1 - pull * 0.84,
            rotate: (sources.length === 1 ? turn * 0.6 : Math.sin(turn) * 0.35) * (1 - pull * 0.3),
            alpha: 1 - span(swirl, 0.86, 1),
            after: () => {
              context.globalAlpha = pull * 0.85;
              context.fillStyle = colors[index % colors.length]!;
              context.fillRect(-box.width, -box.height, box.width * 2, box.height * 2);
            },
          });
        });
        colors.slice(0, 3).forEach((color, index) => {
          const angle = turn + index * 2.1;
          const offset = result.width * 0.07 * (1 - swirl);
          paintGlow(
            context,
            result.x + Math.cos(angle) * offset,
            result.y + Math.sin(angle) * offset,
            result.width * (0.1 + 0.42 * pull),
            color,
            pull,
          );
        });
        paintGlow(context, result.x, result.y, result.width * 0.2 * pull, "#fffaf0", pull);
        return;
      }
      const settle = span(ms, burstMs, burstMs + 300);
      paintGlow(context, result.x, result.y, result.width * 1.25, colors.at(-1)!, 0.7 * (1 - settle));
      paintCard(context, result, result, {
        scale: mix(0.3, 1, overshoot(settle)),
        rotate: (1 - easeOut(settle)) * -0.16,
        after: () => {
          context.fillStyle = `rgb(255 250 240 / ${(1 - span(ms, burstMs, burstMs + 190)) ** 1.4})`;
          context.fillRect(-result.width, -result.height, result.width * 2, result.height * 2);
        },
      });
      paintBurst(context, result, result.radius, span(ms, burstMs, endMs), colors);
    },
    onDone,
    [[burstMs, onBurst]],
  );
}
