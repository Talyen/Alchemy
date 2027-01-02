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

interface Shield {
  effect: EffectStage | null;
  size: number;
  card: { width: number; height: number; radius: number };
}

const LIGHT = colorChannels(keywordDefinitions.block.shineColors[0]!);

/** Steel closes around the card at each fully blocked hit, and breaks off it when Block runs out. */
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
  const stage = useRef<Shield | null>(null);
  const request = useRef(0);
  const previousBlock = useRef(block);
  const ranOutAt = useRef(-Infinity);
  const hitAt = useRef(-Infinity);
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
      if (current && !stage.current) stage.current = buildShield(frame, side);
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
    const now = performance.now();
    if (previousBlock.current > 0 && block === 0) ranOutAt.current = now;
    previousBlock.current = block;
    if (!cue) {
      lastSequence.current = 0;
      return;
    }
    const landed = cue.sequence > lastSequence.current;
    lastSequence.current = cue.sequence;
    if (landed) hitAt.current = cue.periodic ? -Infinity : now;
    // Block and the hit that used it up reach the screen a moment apart, in either order.
    const broken = now - Math.min(ranOutAt.current, hitAt.current) < SHIELD_IMPACT.matchMs;
    if (cue.periodic || !(broken || (landed && !cue.healthLost))) return;
    // A held hit is settled too, so Block that expires right after it goes quietly.
    if (broken || block > 0) ranOutAt.current = hitAt.current = -Infinity;
    const strength = cue.healthLost ? 0.5 : clamp01(cue.amount / Math.max(1, maxHealth) / SHIELD_IMPACT.fullRatio);
    playBattleEvent(broken ? "blockBreak" : "blockAbsorb", {
      volume: broken ? 0.9 : 0.6 + 0.4 * strength,
    });
    const frame = frameRef.current;
    if (reducedMotion || !frame || !stage.current) return;
    const art = cardArt(frame);
    // The card resizes with the window, and the steel has to fit it.
    if (art && (art.offsetWidth !== stage.current.card.width || art.offsetHeight !== stage.current.card.height)) {
      stage.current.effect?.dispose();
      stage.current = buildShield(frame, side);
    }
    const ready = stage.current;
    if (!ready?.effect) return;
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

function cardArt(frame: HTMLElement) {
  return frame.parentElement?.querySelector<HTMLElement>(".combatant-art");
}

function buildShield(frame: HTMLElement, side: "player" | "enemy"): Shield | null {
  const art = cardArt(frame);
  if (!art?.offsetHeight) return null;
  const card = {
    width: art.offsetWidth,
    height: art.offsetHeight,
    radius: parseFloat(getComputedStyle(art).borderTopLeftRadius) || 0,
  };
  const canvas = document.createElement("canvas");
  const size = Math.max(card.width, card.height) * SHIELD_IMPACT.canvasRatio;
  canvas.style.width = canvas.style.height = `${size}px`;
  canvas.style.translate = `${-facing(side) * SHIELD_IMPACT.awayShift * card.height}px`;
  const effect = createEffectStage(canvas, { fragment: SHIELD_SHADER, width: size, height: size });
  const shield = { effect, size, card };
  if (effect) frame.replaceChildren(canvas);
  effect?.draw(shieldUniforms(shield, side, 9, false, 0));
  return shield;
}

/** Which way the other combatant stands. */
function facing(side: "player" | "enemy") {
  return side === "player" ? 1 : -1;
}

function shieldUniforms(
  { size, card }: Shield,
  side: "player" | "enemy",
  seconds: number,
  broken: boolean,
  strength: number,
) {
  // The blow lands on the edge that faces the other combatant.
  const toward = facing(side);
  return {
    uTime: seconds,
    uCenter: [size / 2 + toward * SHIELD_IMPACT.awayShift * card.height, size / 2],
    uCard: [card.width, card.height],
    uRadius: card.radius,
    uStrike: [(toward * card.width) / card.height / 2, -0.08],
    uLight: LIGHT,
    uBroken: broken ? 1 : 0,
    uForce: 0.5 + 0.5 * strength,
    uFacing: toward,
  };
}
