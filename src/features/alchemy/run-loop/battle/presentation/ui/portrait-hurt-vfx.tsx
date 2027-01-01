import { HurtSparkBurst } from "./hurt-spark-burst";
import { COMBAT_EMPHASIS, REACTION_IMPACT } from "@/lib/game-constants";
import { hasReactionEffect } from "@/lib/animation/reaction-effect-renderer";
import type { CSSProperties } from "react";
import type { CombatImpactCue } from "../../../../shared/types";

export interface PortraitImpactVfxProps {
  pulse: CombatImpactCue | null;
  isDead?: boolean;
  showHealthFlash?: boolean;
}

export function PortraitImpactVfx({ pulse, isDead = false, showHealthFlash }: PortraitImpactVfxProps) {
  if (pulse === null) return null;

  const displayFlash = showHealthFlash ?? (!isDead && pulse.healthLost);

  const sparks = pulse.emphasis ? COMBAT_EMPHASIS[pulse.emphasis] : pulse.reactionColors ? REACTION_IMPACT : undefined;

  return (
    <>
      {displayFlash ? (
        <div
          key={pulse.sequence}
          data-testid="portrait-health-loss-flash"
          className="pointer-events-none absolute inset-0 z-20 animate-hurt-flash rounded-[inherit] bg-red-950/85"
        />
      ) : null}
      {pulse.emphasis || pulse.reactionColors ? (
        <div
          key={`contact-${pulse.sequence}`}
          className="portrait-contact-flash pointer-events-none absolute inset-0 z-20 rounded-[inherit]"
          data-emphasis={pulse.emphasis}
        />
      ) : null}
      <HurtSparkBurst
        flashToken={pulse.sequence}
        colors={pulse.reactionColors ?? pulse.colors}
        {...(sparks ? { count: sparks.sparkCount, speed: sparks.sparkSpeed } : {})}
      />
    </>
  );
}

/** Light thrown onto the scene behind the portrait. Reactions send one ring per keyword. */
export function PortraitImpactWave({
  pulse,
  drawsReactions = false,
}: {
  pulse: CombatImpactCue | null;
  drawsReactions?: boolean;
}) {
  if (!pulse || (!pulse.emphasis && !pulse.reactionColors)) return null;
  const color = pulse.reactionColors?.[0] ?? pulse.colors[0];
  // Reactions with an effect of their own draw it instead of the plain rings.
  const ownEffect = drawsReactions && (pulse.reactionIds?.every(hasReactionEffect) ?? false);
  const rings = ownEffect
    ? []
    : (pulse.reactionColors ?? (pulse.emphasis === "crushing" || pulse.emphasis === "record" ? [color] : []));
  return (
    <div
      key={pulse.sequence}
      aria-hidden="true"
      data-testid="portrait-impact-wave"
      data-emphasis={pulse.emphasis}
      className="portrait-impact-wave pointer-events-none absolute inset-0"
      style={{ "--impact-color": color, "--impact-secondary": pulse.reactionColors?.[1] ?? color } as CSSProperties}
    >
      <span className="portrait-impact-bloom" />
      {rings.map((ring, index) => (
        <span
          key={ring}
          className="portrait-impact-ring rounded-shell-hero"
          style={{ borderColor: ring, animationDelay: `${index * 90}ms` }}
        />
      ))}
    </div>
  );
}
