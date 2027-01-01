import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { keywordDefinitions } from "@/features/alchemy/shared/config/game-data-catalog";
import { playBattleEvent } from "@/lib/audio";
import { SHIELD_IMPACT } from "@/lib/game-constants";
import { clamp01 } from "@/lib/math";
import type { CombatImpactCue } from "../../../../shared/types";

const SHIELD_PATH = "M50 3 L93 17 V56 C93 84 74 102 50 113 C26 102 7 84 7 56 V17 Z";
/** Pieces share one break point, so together they redraw the whole shield. */
const BREAK_POINT = [46, 50] as const;
const BREAK_EDGE = [
  [30, -10],
  [72, -10],
  [112, 22],
  [112, 66],
  [78, 126],
  [44, 126],
  [-12, 96],
  [-12, 30],
] as const;
const SHARDS = BREAK_EDGE.map((corner, index) => {
  const next = BREAK_EDGE[(index + 1) % BREAK_EDGE.length]!;
  const x = (corner[0] + next[0]) / 2 - BREAK_POINT[0];
  const y = (corner[1] + next[1]) / 2 - BREAK_POINT[1];
  const reach = Math.hypot(x, y);
  return {
    points: [BREAK_POINT, corner, next].map((point) => point.join(",")).join(" "),
    x: (x / reach) * (38 + (index % 3) * 14),
    y: (y / reach) * (34 + (index % 2) * 16) + 14,
    turn: (index % 2 ? 1 : -1) * (28 + index * 9),
  };
});

interface ShieldHit {
  sequence: number;
  broken: boolean;
  strength: number;
}

/** A shield meets each fully blocked hit, sized by the damage it stopped, and breaks when Block runs out. */
export function ShieldImpact({
  cue,
  block,
  maxHealth,
  side,
}: {
  cue: CombatImpactCue | null;
  block: number;
  maxHealth: number;
  side: "player" | "enemy";
}) {
  const reducedMotion = useReducedMotionPreference();
  const previousBlock = useRef(block);
  const ranOutAt = useRef(-Infinity);
  const lastSequence = useRef(cue?.sequence ?? 0);
  const [hit, setHit] = useState<ShieldHit | null>(null);
  useLayoutEffect(() => {
    // Block and the hit that used it up can reach the screen a moment apart.
    if (previousBlock.current > 0 && block === 0) ranOutAt.current = performance.now();
    previousBlock.current = block;
    if (!cue) {
      lastSequence.current = 0;
      return;
    }
    if (cue.sequence <= lastSequence.current) return;
    lastSequence.current = cue.sequence;
    const broken = performance.now() - ranOutAt.current < SHIELD_IMPACT.matchMs;
    if (reducedMotion || cue.periodic || (cue.healthLost && !broken)) return;
    ranOutAt.current = -Infinity;
    const share = cue.amount / Math.max(1, maxHealth) / SHIELD_IMPACT.fullRatio;
    setHit({ sequence: cue.sequence, broken, strength: cue.healthLost ? 0.5 : clamp01(share) });
    playBattleEvent("blockAbsorb", { volume: broken ? 0.6 : 0.8 });
    if (broken) playBattleEvent("shatter", { volume: 0.7, rate: 1.25 });
  }, [cue, block, maxHealth, reducedMotion]);
  useEffect(() => {
    if (!hit) return;
    const timer = window.setTimeout(() => setHit(null), hit.broken ? SHIELD_IMPACT.breakMs : SHIELD_IMPACT.durationMs);
    return () => window.clearTimeout(timer);
  }, [hit]);

  if (!hit || reducedMotion) return null;
  const { broken, strength } = hit;
  const [light, , edge] = [...keywordDefinitions.block.shineColors, "#bfdbfe"];
  return (
    <div
      key={hit.sequence}
      aria-hidden="true"
      data-testid="shield-impact"
      data-shield={broken ? "broken" : "held"}
      className="shield-impact"
      style={
        {
          "--shield-size": `${52 + strength * 42}%`,
          "--shield-facing": side === "player" ? 1 : -1,
          "--shield-color": light,
          "--shield-ms": `${broken ? SHIELD_IMPACT.breakMs : SHIELD_IMPACT.durationMs}ms`,
        } as CSSProperties
      }
    >
      <span className="shield-impact-bloom" />
      <svg viewBox="0 0 100 116" className="shield-impact-plate">
        <defs>
          <linearGradient id={`shield-${side}`} x1="0" y1="0" x2="0.6" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.75" />
            <stop offset="0.4" stopColor={light} stopOpacity="0.5" />
            <stop offset="1" stopColor={edge} stopOpacity="0.2" />
          </linearGradient>
          <clipPath id={`shield-clip-${side}`}>
            <path d={SHIELD_PATH} />
          </clipPath>
        </defs>
        {broken ? (
          SHARDS.map((shard) => (
            <g
              key={shard.points}
              className="shield-impact-shard"
              style={
                {
                  "--shard-x": `${shard.x}px`,
                  "--shard-y": `${shard.y}px`,
                  "--shard-turn": `${shard.turn}deg`,
                } as CSSProperties
              }
            >
              <g clipPath={`url(#shield-clip-${side})`}>
                <polygon points={shard.points} fill={`url(#shield-${side})`} stroke="#f4faff" strokeWidth="1.4" />
              </g>
            </g>
          ))
        ) : (
          <>
            <path d={SHIELD_PATH} fill={`url(#shield-${side})`} stroke="#f4faff" strokeWidth="2.6" />
            <path
              d={SHIELD_PATH}
              fill="none"
              stroke={light}
              strokeWidth="1.4"
              transform="translate(50 58) scale(0.84) translate(-50 -58)"
              opacity="0.8"
            />
          </>
        )}
      </svg>
      {!broken && (
        <svg viewBox="0 0 100 116" className="shield-impact-ripple">
          <path d={SHIELD_PATH} fill="none" stroke={light} strokeWidth="2" />
        </svg>
      )}
    </div>
  );
}
