import { shouldReduceMotion } from "./animation-prefs";
import { CARD_BURN_MOTION, CARD_FLIGHT_Z_INDEX } from "@/lib/game-constants";
import { clamp } from "@/lib/math";
import { resolveCanvasBackingScale } from "./canvas-lifecycle";

const MASK_WIDTH = 96;
const MASK_HEIGHT = 128;
const NOISE_CELL = 14;

function hash(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

function smoothNoise(x: number, y: number): number {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const u = (x - left) ** 2 * (3 - 2 * (x - left));
  const v = (y - top) ** 2 * (3 - 2 * (y - top));
  const upper = hash(left, top) * (1 - u) + hash(left + 1, top) * u;
  const lower = hash(left, top + 1) * (1 - u) + hash(left + 1, top + 1) * u;
  return upper * (1 - v) + lower * v;
}

/** When each point catches fire, from 0 at the bottom edge to 1 at the top, with a ragged front. */
function createBurnTimes(): Float32Array {
  const times = new Float32Array(MASK_WIDTH * MASK_HEIGHT);
  for (let y = 0; y < MASK_HEIGHT; y++) {
    for (let x = 0; x < MASK_WIDTH; x++) {
      const coarse = smoothNoise(x / NOISE_CELL, y / NOISE_CELL);
      const fine = smoothNoise(x / 4 + 50, y / 4 + 50);
      times[y * MASK_WIDTH + x] = (1 - y / MASK_HEIGHT) * 0.62 + coarse * 0.28 + fine * 0.1;
    }
  }
  // Span the whole range so flames appear at once and finish with the clock.
  const first = Math.min(...times);
  const range = Math.max(...times) - first;
  return times.map((time) => (time - first) / range);
}

function createLayer() {
  const canvas = document.createElement("canvas");
  canvas.width = MASK_WIDTH;
  canvas.height = MASK_HEIGHT;
  const context = canvas.getContext("2d");
  return context ? { canvas, context, pixels: context.createImageData(MASK_WIDTH, MASK_HEIGHT) } : null;
}

/**
 * Burns a copy of the card artwork inside `source` from the bottom edge up. Cosmetic
 * only: call it after the removal is accepted. The copy lives on the body, so the
 * outgoing screen can fade beneath it.
 */
export function burnCardAway(source: Element | null): void {
  const artwork = source?.querySelector("img");
  if (!artwork || shouldReduceMotion()) return;
  const rect = artwork.getBoundingClientRect();
  if (rect.width <= 0 || artwork.naturalWidth <= 0) return;

  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  const cut = createLayer();
  const embers = createLayer();
  if (!context || !cut || !embers) return;

  const margin = rect.width * 0.35;
  const width = rect.width + margin * 2;
  const height = rect.height + margin * 2;
  const density = resolveCanvasBackingScale(width, height);
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  canvas.setAttribute("aria-hidden", "true");
  canvas.className = "card-burn";
  canvas.style.cssText = `left:${rect.left - margin}px;top:${rect.top - margin}px;width:${width}px;height:${height}px;z-index:${CARD_FLIGHT_Z_INDEX}`;

  const frame = artwork.closest<HTMLElement>(".surface") ?? artwork;
  const stageScale = artwork.offsetWidth > 0 ? rect.width / artwork.offsetWidth : 1;
  const radius = (parseFloat(getComputedStyle(frame).borderTopLeftRadius) || 0) * stageScale;
  const cover = Math.max(rect.width / artwork.naturalWidth, rect.height / artwork.naturalHeight);
  const cropWidth = rect.width / cover;
  const cropHeight = rect.height / cover;
  const cropX = (artwork.naturalWidth - cropWidth) / 2;
  const cropY = (artwork.naturalHeight - cropHeight) / 2;
  const times = createBurnTimes();
  const { durationMs, sparkCount } = CARD_BURN_MOTION;

  function draw(progress: number) {
    if (!context || !cut || !embers) return;
    const front = progress * 1.04 - 0.01;
    for (let index = 0; index < times.length; index++) {
      const remaining = times[index]! - front;
      const offset = index * 4;
      cut.pixels.data[offset + 3] = clamp(remaining / 0.025, 0, 1) * 255;
      // White-hot at the edge, through orange, to charred card just ahead of it.
      const heat = clamp(1 - remaining / 0.07, 0, 1);
      const char = clamp(1 - remaining / 0.2, 0, 1);
      const alive = remaining > 0 ? 1 : clamp(1 + remaining / 0.02, 0, 1);
      embers.pixels.data[offset] = 255 * heat;
      embers.pixels.data[offset + 1] = 215 * heat ** 2.2;
      embers.pixels.data[offset + 2] = 130 * heat ** 5;
      embers.pixels.data[offset + 3] = Math.max(heat, char * 0.8) * alive * 255;
    }
    cut.context.putImageData(cut.pixels, 0, 0);
    embers.context.putImageData(embers.pixels, 0, 0);

    context.setTransform(density, 0, 0, density, 0, 0);
    context.clearRect(0, 0, width, height);
    context.save();
    context.beginPath();
    context.roundRect(margin, margin, rect.width, rect.height, radius);
    context.clip();
    context.drawImage(artwork!, cropX, cropY, cropWidth, cropHeight, margin, margin, rect.width, rect.height);
    context.globalCompositeOperation = "destination-in";
    context.drawImage(cut.canvas, margin, margin, rect.width, rect.height);
    context.globalCompositeOperation = "source-over";
    context.drawImage(embers.canvas, margin, margin, rect.width, rect.height);
    context.restore();

    context.globalCompositeOperation = "lighter";
    for (let spark = 0; spark < sparkCount; spark++) {
      const born = hash(spark, 1) * 0.72;
      const age = (progress - born) / 0.28;
      if (age <= 0 || age >= 1) continue;
      const x = margin + rect.width * hash(spark, 2) + (hash(spark, 3) - 0.5) * margin * 0.8 * age;
      const y = margin + rect.height * (1 - born * 1.15) - margin * (0.4 + hash(spark, 4)) * age;
      context.globalAlpha = (1 - age) ** 1.5;
      context.fillStyle = hash(spark, 5) > 0.5 ? "#ffb347" : "#ff7a2a";
      context.beginPath();
      context.arc(x, y, rect.width * (0.005 + 0.008 * hash(spark, 6)) * (1 - age * 0.5), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
  }

  draw(0);
  document.body.append(canvas);
  frame.style.visibility = "hidden";
  const start = performance.now();
  requestAnimationFrame(function step(now: number) {
    const progress = clamp((now - start) / durationMs, 0, 1);
    if (progress < 1) {
      draw(progress);
      requestAnimationFrame(step);
      return;
    }
    canvas.remove();
    frame.style.visibility = "";
  });
}
