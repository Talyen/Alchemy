import { useLayoutEffect, useRef } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { animateImpactBurst, createImpactBurst } from "@/lib/animation/impact-burst";
import { resolveCanvasBackingScale } from "@/lib/animation/canvas-lifecycle";
import { IMPACT_BURST } from "@/lib/game-constants";

/** The heaviest hits blow sparks and light out through the side away from the attacker. */
export function ImpactBurst({
  token,
  colors,
  count,
  away,
}: {
  token: number;
  colors: readonly string[];
  count: number;
  away: 1 | -1;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotionPreference();
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    const art = canvas?.parentElement;
    if (reducedMotion || !canvas || !art?.offsetWidth || !art.offsetHeight) return;
    const { margin, durationMs, maxPixels } = IMPACT_BURST;
    const pad = Math.round(art.offsetHeight * margin);
    const width = art.offsetWidth + pad * 2;
    const height = art.offsetHeight + pad * 2;
    const ratio = resolveCanvasBackingScale(width, height, { maxPixels });
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    Object.assign(canvas.style, { left: `${-pad}px`, top: `${-pad}px`, width: `${width}px`, height: `${height}px` });
    const context = canvas.getContext("2d");
    if (!context) return;
    context.scale(ratio, ratio);
    const burst = createImpactBurst(
      { x: pad, y: pad, width: art.offsetWidth, height: art.offsetHeight },
      away,
      count,
      colors,
    );
    return animateImpactBurst(context, burst, { width, height, unit: art.offsetHeight, duration: durationMs });
  }, [away, colors, count, reducedMotion, token]);

  return reducedMotion ? null : (
    <canvas ref={canvasRef} data-testid="impact-burst" className="pointer-events-none absolute z-30 max-w-none" />
  );
}
