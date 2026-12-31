import { useEffect, useRef, useState } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { COUNT_ROLL_MS } from "@/lib/game-constants";

/**
 * Counts the displayed number to its new value. Display only: callers keep the real value in accessible names.
 * `countInDelayMs` also counts up from zero on mount, after that delay.
 */
export function useRollingNumber(value: number, countInDelayMs?: number): number {
  const reducedMotion = useReducedMotionPreference();
  const [shown, setShown] = useState(countInDelayMs === undefined ? value : 0);
  const shownRef = useRef(shown);
  const delayRef = useRef(countInDelayMs ?? 0);

  useEffect(() => {
    const from = shownRef.current;
    if (reducedMotion || from === value) {
      shownRef.current = value;
      // Keep state current too, so turning reduced motion off does not reveal an older number.
      setShown(value);
      return;
    }
    const start = performance.now() + delayRef.current;
    let frame = requestAnimationFrame(function roll(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / COUNT_ROLL_MS));
      shownRef.current = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      setShown(shownRef.current);
      if (progress < 1) frame = requestAnimationFrame(roll);
      else delayRef.current = 0;
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reducedMotion]);

  return reducedMotion ? value : shown;
}
