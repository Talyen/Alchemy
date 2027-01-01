import { useLayoutEffect, useRef, useState } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { getTalentKeywordProgress } from "@/features/alchemy/shared/config/game-data-catalog";
import { playUISound } from "@/lib/audio";
import { TALENT_XP_REPLAY } from "@/lib/game-constants";

/** Each level in a run rings the next note of a major chord, holding at the octave. */
const LEVEL_UP_STEPS = [1, 5 / 4, 3 / 2, 5 / 3, 2] as const;

function readProgress(xp: number) {
  const { displayLevel, xpForNext, xpRemaining } = getTalentKeywordProgress(xp, 0);
  return { level: displayLevel, percent: ((xpForNext - xpRemaining) / xpForNext) * 100 };
}

/**
 * Replays XP earned from its starting amount to the total, one level at a time.
 * React always renders the final width; the replay writes the fill directly, so an
 * interrupted or skipped replay still ends on the true value.
 */
export function useTalentXpReplay({
  totalXP,
  gainedXP,
  enabled,
  order,
}: {
  totalXP: number;
  gainedXP: number;
  enabled: boolean;
  order: number;
}) {
  const reducedMotion = useReducedMotionPreference();
  const barRef = useRef<HTMLDivElement>(null);
  const finalLevel = readProgress(totalXP).level;
  const startXP = Math.max(0, totalXP - gainedXP);
  const active = enabled && !reducedMotion && startXP < totalXP;
  const [level, setLevel] = useState(() => (active ? readProgress(startXP).level : finalLevel));

  useLayoutEffect(() => {
    const fill = barRef.current?.firstElementChild;
    if (!active || !(fill instanceof HTMLElement)) return;
    const start = readProgress(startXP);
    const levels = finalLevel - start.level;
    const { startMs, baseMs, perLevelMs, maxMs, staggerMs } = TALENT_XP_REPLAY;
    const duration = Math.min(maxMs, baseMs + levels * perLevelMs);
    fill.style.width = `${start.percent}%`;
    const startAt = performance.now() + startMs + order * staggerMs;
    let shownLevel: number | null = null;
    let frame = requestAnimationFrame(function replay(now: number) {
      const progress = Math.min(1, Math.max(0, (now - startAt) / duration));
      // Interpolate across bars, not raw XP, so a cheap early level does not flash past.
      const eased = progress < 0.5 ? 2 * progress ** 2 : 1 - (-2 * progress + 2) ** 2 / 2;
      const end = readProgress(totalXP);
      const position = start.level + start.percent / 100;
      const reached = position + (end.level + end.percent / 100 - position) * eased;
      const nextLevel = progress === 1 ? end.level : Math.floor(reached);
      fill.style.width = `${progress === 1 ? end.percent : (reached - nextLevel) * 100}%`;
      if (nextLevel !== shownLevel) {
        if (shownLevel !== null && nextLevel > shownLevel)
          playUISound("talentLevelUp", {
            rate: LEVEL_UP_STEPS[Math.min(nextLevel - start.level, LEVEL_UP_STEPS.length) - 1]!,
            cooldownMs: 0,
          });
        shownLevel = nextLevel;
        setLevel(nextLevel);
      }
      if (progress < 1) frame = requestAnimationFrame(replay);
    });
    return () => {
      cancelAnimationFrame(frame);
      fill.style.width = `${readProgress(totalXP).percent}%`;
      setLevel(finalLevel);
    };
  }, [active, finalLevel, order, startXP, totalXP]);

  return {
    barRef,
    level: active ? level : finalLevel,
    levelsGained: active ? level - readProgress(startXP).level : 0,
  };
}
