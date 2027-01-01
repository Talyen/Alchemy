import { useEffect, useLayoutEffect, useRef } from "react";

import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { keywordDefinitions } from "@/features/alchemy/shared/config/game-data-catalog";
import { SHIELD_SHADER } from "@/lib/animation/card-effect-shaders";
import { colorChannels } from "@/lib/animation/card-ceremony";
import { createEffectStage, warmEffect, type EffectStage } from "@/lib/animation/effect-stage";
import { playBattleEvent } from "@/lib/audio";
import { SHIELD_IMPACT } from "@/lib/game-constants";
import { clamp01 } from "@/lib/math";
import type { CombatImpactCue } from "../../../../shared/types";

const LIGHT = colorChannels(keywordDefinitions.block.shineColors[0]!);

/** A steel shield meets each fully blocked hit, sized by the damage it stopped, and breaks when Block runs out. */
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
  const frameRef = useRef<HTMLDivElement>(null);
  const stage = useRef<{ effect: EffectStage | null; size: number; portrait: number } | null>(null);
  const request = useRef(0);
  const previousBlock = useRef(block);
  const ranOutAt = useRef(-Infinity);
  const lastSequence = useRef(cue?.sequence ?? 0);
  const armed = block > 0 && !reducedMotion;

  useEffect(() => {
    if (!reducedMotion) void warmEffect(SHIELD_SHADER);
  }, [reducedMotion]);
  // Gaining Block readies the shield, so the first blocked hit never waits for it.
  useEffect(() => {
    const frame = frameRef.current;
    if (!armed || !frame || stage.current) return;
    let current = true;
    void warmEffect(SHIELD_SHADER).then(() => {
      const portrait = frame.parentElement?.offsetHeight;
      if (!current || !portrait || stage.current) return;
      const canvas = document.createElement("canvas");
      const size = portrait * SHIELD_IMPACT.canvasRatio;
      const effect = createEffectStage(canvas, { fragment: SHIELD_SHADER, width: size, height: size });
      stage.current = { effect, size, portrait };
      if (effect) frame.replaceChildren(canvas);
      effect?.draw(shieldUniforms(stage.current, side, 9, false, 0));
    });
    return () => {
      current = false;
    };
  }, [armed, side]);
  useEffect(
    () => () => {
      cancelAnimationFrame(request.current);
      stage.current?.effect?.dispose();
      stage.current = null;
    },
    [],
  );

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
    const strength = cue.healthLost ? 0.5 : clamp01(cue.amount / Math.max(1, maxHealth) / SHIELD_IMPACT.fullRatio);
    playBattleEvent(broken ? "blockBreak" : "blockAbsorb", {
      volume: broken ? 0.9 : 0.6 + 0.4 * strength,
    });
    const frame = frameRef.current;
    const ready = stage.current;
    if (!frame || !ready?.effect) return;
    const { effect } = ready;
    const duration = broken ? SHIELD_IMPACT.breakMs : SHIELD_IMPACT.durationMs;
    const start = performance.now();
    cancelAnimationFrame(request.current);
    frame.dataset.shield = broken ? "broken" : "held";
    const step = (now: number) => {
      const ms = Math.max(0, now - start);
      if (ms >= duration) {
        delete frame.dataset.shield;
        return;
      }
      effect.draw(shieldUniforms(ready, side, ms / 1000, broken, strength));
      request.current = requestAnimationFrame(step);
    };
    step(start);
  }, [cue, block, maxHealth, reducedMotion, side]);

  return <div ref={frameRef} aria-hidden="true" data-testid="shield-impact" className="shield-impact" />;
}

function shieldUniforms(
  { size, portrait }: { size: number; portrait: number },
  side: "player" | "enemy",
  seconds: number,
  broken: boolean,
  strength: number,
) {
  // Each shield stands a little toward the other combatant and is struck on that side.
  const facing = side === "player" ? 1 : -1;
  return {
    uTime: seconds,
    uCenter: [size / 2 + facing * portrait * 0.07, size / 2],
    uStrike: [facing * 0.17, -0.1],
    uLight: LIGHT,
    uSize: portrait * (SHIELD_IMPACT.height + 0.22 * strength),
    uBroken: broken ? 1 : 0,
    uForce: 0.5 + 0.5 * strength,
    uFacing: facing,
  };
}
