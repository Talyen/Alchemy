import { useLayoutEffect, useRef, useState } from "react";

import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { SLICE_PRIMARY_CLIP_PATH, SLICE_SECONDARY_CLIP_PATH } from "@/lib/animation/slice-crack";
import { drawSliceFrame } from "@/lib/animation/slice-draw";
import { computeSliceVisual } from "@/lib/animation/slice-timeline";
import { playSliceDeath } from "@/lib/audio";
import { COMBAT_EMPHASIS, SLICE_DEATH_DURATION_MS } from "@/lib/game-constants";
import { cn } from "@/lib/utils";

const SLICE_HALF_FRAME_CLASS = "border border-border/80";

interface SliceDeathProps {
  imageUrl: string;
  frame?: HTMLCanvasElement | undefined;
  alt: string;
  imageClassName: string;
  /** Freezes the struck portrait for a beat before the cut. Total duration is unchanged. */
  hitStop?: boolean;
}

function applyHalfTransform(
  el: HTMLElement,
  offsetX: number,
  offsetY: number,
  twistDeg: number,
  opacity: number,
): void {
  el.style.transform = `translate(${offsetX}px, ${offsetY}px) rotate(${twistDeg}deg)`;
  el.style.opacity = String(opacity);
}

export function SliceDeath({ imageUrl, frame, alt, imageClassName, hitStop = false }: SliceDeathProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const leftFrameRef = useRef<HTMLCanvasElement>(null);
  const rightFrameRef = useRef<HTMLCanvasElement>(null);
  const [complete, setComplete] = useState(shouldReduceMotion);
  // Latched at the moment of death; the impact cue clears while the cut is still playing.
  const hitStopRef = useRef(hitStop);

  useLayoutEffect(() => {
    if (shouldReduceMotion()) return;

    // Copy the latched video pixels before the slice starts, without an image
    // decode or a static-art replacement between the live and death surfaces.
    if (frame) {
      for (const half of [leftFrameRef.current, rightFrameRef.current]) {
        if (!half) continue;
        half.width = frame.width;
        half.height = frame.height;
        half.getContext("2d")?.drawImage(frame, 0, 0);
      }
    }

    const root = rootRef.current;
    const canvas = canvasRef.current;
    const left = leftRef.current;
    const right = rightRef.current;
    if (!root || !canvas || !left || !right) return;

    let rafId: number | null = null;
    let running = true;
    let started = false;
    let cut = false;
    const holdMs = hitStopRef.current ? COMBAT_EMPHASIS.lethal.holdMs : 0;

    const startSlice = (w: number, h: number) => {
      canvas.width = w * 2;
      canvas.height = h * 2;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setComplete(true);
        return;
      }

      started = true;
      const originX = w / 2;
      const originY = h / 2;
      const start = performance.now();

      const frame = (now: number) => {
        rafId = null;
        if (!running) return;
        if (now - start < holdMs) {
          rafId = requestAnimationFrame(frame);
          return;
        }
        if (!cut) {
          cut = true;
          playSliceDeath();
        }
        const progress = Math.min((now - start - holdMs) / (SLICE_DEATH_DURATION_MS - holdMs), 1);
        const visual = computeSliceVisual(progress, w, h);
        applyHalfTransform(left, visual.leftOffset.x, visual.leftOffset.y, -visual.twistDeg, visual.halfOpacity);
        applyHalfTransform(right, visual.rightOffset.x, visual.rightOffset.y, visual.twistDeg, visual.halfOpacity);
        drawSliceFrame(ctx, visual, w, h, originX, originY);
        if (progress < 1) {
          rafId = requestAnimationFrame(frame);
        } else {
          setComplete(true);
        }
      };

      frame(start);
    };

    const tryStart = () => {
      if (!running || started) return;
      const rect = root.getBoundingClientRect();
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      if (w === 0 || h === 0) {
        rafId = requestAnimationFrame(tryStart);
        return;
      }
      startSlice(w, h);
    };

    tryStart();
    return () => {
      running = false;
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [imageUrl, frame]);

  if (complete) {
    return <div className={cn("w-full", imageClassName)} />;
  }

  return (
    <div ref={rootRef} className="relative w-full overflow-visible">
      <div ref={leftRef} className="w-full" style={{ transformOrigin: "center center" }}>
        <div className="rounded-shell-hero" style={{ clipPath: SLICE_PRIMARY_CLIP_PATH }}>
          {frame ? (
            <canvas ref={leftFrameRef} role="img" aria-label={alt} className={cn("block w-full", imageClassName)} />
          ) : (
            <img
              src={imageUrl}
              alt={alt}
              className={cn("block w-full", SLICE_HALF_FRAME_CLASS, imageClassName)}
              loading="eager"
            />
          )}
        </div>
      </div>
      <div ref={rightRef} className="absolute inset-0 w-full" style={{ transformOrigin: "center center" }}>
        <div className="rounded-shell-hero" style={{ clipPath: SLICE_SECONDARY_CLIP_PATH }}>
          {frame ? (
            <canvas ref={rightFrameRef} aria-hidden="true" className={cn("block w-full", imageClassName)} />
          ) : (
            <img
              src={imageUrl}
              alt=""
              className={cn("block w-full", SLICE_HALF_FRAME_CLASS, imageClassName)}
              loading="eager"
            />
          )}
        </div>
      </div>
      <canvas ref={canvasRef} className="pointer-events-none absolute -top-1/2 -left-1/2 z-10 h-[200%] w-[200%]" />
    </div>
  );
}
