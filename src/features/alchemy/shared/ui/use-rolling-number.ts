import { useEffect, useRef, useState } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { playCountLanding, playCountTick } from "@/lib/audio";
import { COUNT_ROLL_MS } from "@/lib/game-constants";

/** Amounts still counting up from zero. The last to finish sounds for all of them. */
let countsRunning = 0;

/**
 * Counts the displayed number to its new value. Display only: callers keep the real value in accessible names.
 * `countInDelayMs` also counts up from zero on mount, after that delay.
 */
export function useRollingNumber(value: number, countInDelayMs?: number): number {
  const reducedMotion = useReducedMotionPreference();
  const [shown, setShown] = useState(countInDelayMs === undefined ? value : 0);
  const shownRef = useRef(shown);
  const delayRef = useRef(countInDelayMs ?? 0);
  // Only amounts that count up from zero tick; Gold spent or gained has its own sound.
  const ticksRef = useRef(countInDelayMs !== undefined);

  useEffect(() => {
    const from = shownRef.current;
    if (reducedMotion || from === value) {
      shownRef.current = value;
      // Keep state current too, so turning reduced motion off does not reveal an older number.
      setShown(value);
      return;
    }
    const start = performance.now() + delayRef.current;
    let counting = ticksRef.current;
    if (counting) countsRunning += 1;
    const stopCounting = () => {
      if (!counting) return;
      counting = false;
      countsRunning -= 1;
    };
    let frame = requestAnimationFrame(function roll(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / COUNT_ROLL_MS));
      const next = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      if (ticksRef.current && next !== shownRef.current) playCountTick();
      shownRef.current = next;
      setShown(shownRef.current);
      if (progress < 1) frame = requestAnimationFrame(roll);
      else {
        delayRef.current = 0;
        if (counting && countsRunning === 1) playCountLanding();
        stopCounting();
        ticksRef.current = false;
      }
    });
    return () => {
      cancelAnimationFrame(frame);
      stopCounting();
    };
  }, [value, reducedMotion]);

  return reducedMotion ? value : shown;
}
