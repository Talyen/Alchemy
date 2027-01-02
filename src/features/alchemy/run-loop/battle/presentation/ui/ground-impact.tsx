import { useEffect, useLayoutEffect, useRef } from "react";

import { GROUND_IMPACT_SHADER } from "@/lib/animation/card-effect-shaders";
import { colorChannels } from "@/lib/animation/card-ceremony";
import { createEffectStage, warmEffect, type EffectStage } from "@/lib/animation/effect-stage";
import { COMPANION_LANDING } from "@/lib/game-constants";

/** Dust and grit thrown along the ground by a card that has just dropped. Mount it before contact so it is ready. */
export function GroundImpact({ landed, color }: { landed: boolean; color: string }) {
  const frameRef = useRef<HTMLDivElement>(null);
  const stage = useRef<{ effect: EffectStage; width: number } | null>(null);

  useEffect(() => {
    let current = true;
    void warmEffect(GROUND_IMPACT_SHADER).then(() => {
      const frame = frameRef.current;
      if (!current || !frame?.offsetWidth) return;
      const { wide, above, below } = COMPANION_LANDING.dust;
      const width = frame.offsetWidth;
      const size = { width: width * wide, height: width * (above + below) };
      const canvas = document.createElement("canvas");
      Object.assign(canvas.style, {
        position: "absolute",
        maxWidth: "none",
        width: `${size.width}px`,
        height: `${size.height}px`,
        left: `${(width - size.width) / 2}px`,
        bottom: `${-below * width}px`,
      });
      const effect = createEffectStage(canvas, { fragment: GROUND_IMPACT_SHADER, ...size });
      if (!effect) return;
      frame.replaceChildren(canvas);
      stage.current = { effect, width };
    });
    return () => {
      current = false;
      stage.current?.effect.dispose();
      stage.current = null;
    };
  }, []);

  useLayoutEffect(() => {
    if (!landed || !stage.current) return;
    const { effect, width } = stage.current;
    const { wide, above, durationMs } = COMPANION_LANDING.dust;
    const light = colorChannels(color);
    const start = performance.now();
    let request = 0;
    const step = (now: number) => {
      const ms = Math.max(0, now - start);
      effect.draw({
        uTime: ms / 1000,
        uEnd: durationMs / 1000,
        uGround: [(width * wide) / 2, width * above],
        uWidth: width,
        uLight: light,
      });
      if (ms < durationMs) request = requestAnimationFrame(step);
    };
    step(start);
    return () => cancelAnimationFrame(request);
  }, [landed, color]);

  return (
    <div
      ref={frameRef}
      aria-hidden="true"
      data-testid="ground-impact"
      className="pointer-events-none absolute inset-0"
    />
  );
}
