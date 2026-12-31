import { useEffect, useRef, useState } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { COUNT_ROLL_MS } from "@/lib/game-constants";

/** Counts the displayed number to its new value. Display only: callers keep the real value in accessible names. */
export function useRollingNumber(value: number): number {
  const reducedMotion = useReducedMotionPreference();
  const [shown, setShown] = useState(value);
  const shownRef = useRef(value);

  useEffect(() => {
    const from = shownRef.current;
    if (reducedMotion || from === value) {
      shownRef.current = value;
      return;
    }
    const start = performance.now();
    let frame = requestAnimationFrame(function roll(now: number) {
      const progress = Math.min(1, Math.max(0, (now - start) / COUNT_ROLL_MS));
      shownRef.current = Math.round(from + (value - from) * (1 - (1 - progress) ** 3));
      setShown(shownRef.current);
      if (progress < 1) frame = requestAnimationFrame(roll);
    });
    return () => cancelAnimationFrame(frame);
  }, [value, reducedMotion]);

  return reducedMotion ? value : shown;
}
