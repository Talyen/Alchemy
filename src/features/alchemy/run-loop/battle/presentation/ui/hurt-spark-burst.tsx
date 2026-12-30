import { useLayoutEffect, useRef } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { animateHurtSparks, createHurtSparks } from "@/lib/animation/hurt-sparks";
import { HURT_SPARK_COUNT, HURT_SPARK_DURATION_MS } from "@/lib/game-constants";

const HURT_SPARK_BURST_CONFIG = {
  canvasScale: 2,
} as const;

export function HurtSparkBurst({
  flashToken,
  colors,
  count = HURT_SPARK_COUNT,
  speed = 1,
}: {
  flashToken: number;
  colors: readonly string[];
  count?: number;
  speed?: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotionPreference();

  useLayoutEffect(() => {
    if (flashToken <= 0 || reducedMotion) return;

    const canvas = canvasRef.current;
    if (!canvas) return;

    const parent = canvas.parentElement;
    if (!parent) return;

    const rect = parent.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (w === 0 || h === 0) return;

    const cw = w * HURT_SPARK_BURST_CONFIG.canvasScale;
    const ch = h * HURT_SPARK_BURST_CONFIG.canvasScale;
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const artX = (cw - w) / 2;
    const artY = (ch - h) / 2;
    const particles = createHurtSparks(
      cw,
      ch,
      count,
      colors,
      { x: artX, y: artY, width: w, height: h },
      speed === 1 ? {} : { minSpeed: 5 * speed, speedSpan: 9 * speed, sizeSpan: 2.5 * speed },
    );
    return animateHurtSparks(ctx, particles, cw, ch, HURT_SPARK_DURATION_MS, () => {});
  }, [colors, count, flashToken, reducedMotion, speed]);

  if (reducedMotion) return null;

  return (
    <canvas ref={canvasRef} className="pointer-events-none absolute -top-[50%] -left-[50%] z-30 h-[200%] w-[200%]" />
  );
}
