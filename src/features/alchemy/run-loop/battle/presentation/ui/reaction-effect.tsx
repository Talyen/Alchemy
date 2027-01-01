import { useEffect, useLayoutEffect, useRef } from "react";
import { createReactionEffectRenderer, type ReactionEffectRenderer } from "@/lib/animation/reaction-effect-renderer";
import type { CombatImpactCue } from "../../../../shared/types";

/** Plays each reaction's own effect over the portrait and the scene around it. */
export function ReactionEffect({
  pulse,
  onSupport,
}: {
  pulse: CombatImpactCue | null;
  onSupport: (supported: boolean) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const renderer = useRef<ReactionEffectRenderer | null>(null);
  const lastSequence = useRef(0);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    renderer.current = createReactionEffectRenderer(canvas);
    onSupport(renderer.current !== null);
    return () => {
      onSupport(false);
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [onSupport]);

  useEffect(() => {
    const portrait = canvasRef.current?.parentElement;
    if (!portrait || !pulse?.reactionIds || pulse.sequence <= lastSequence.current) return;
    lastSequence.current = pulse.sequence;
    renderer.current?.play(pulse.reactionIds, { width: portrait.offsetWidth, height: portrait.offsetHeight });
  }, [pulse]);

  return (
    <canvas
      ref={canvasRef}
      data-testid="reaction-effect"
      aria-hidden="true"
      className="pointer-events-none invisible absolute top-1/2 left-1/2 z-30 max-w-none -translate-x-1/2 -translate-y-1/2"
    />
  );
}
