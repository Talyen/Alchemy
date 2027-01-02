import { HurtSparkBurst } from "./hurt-spark-burst";
import { ImpactBurst } from "./impact-burst";
import { COMBAT_EMPHASIS, IMPACT_BURST, REACTION_IMPACT } from "@/lib/game-constants";
import type { CSSProperties } from "react";
import type { CombatImpactCue } from "../../../../shared/types";

export interface PortraitImpactVfxProps {
  pulse: CombatImpactCue | null;
  side: "player" | "enemy";
  isDead?: boolean;
  showHealthFlash?: boolean;
}

export function PortraitImpactVfx({ pulse, side, isDead = false, showHealthFlash }: PortraitImpactVfxProps) {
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
      {/* A reaction draws its own effect, which should lead. */}
      {!pulse.reactionColors && (pulse.emphasis === "crushing" || pulse.emphasis === "record") ? (
        <ImpactBurst
          token={pulse.sequence}
          colors={pulse.emphasis === "record" ? IMPACT_BURST.recordColors : pulse.colors}
          count={COMBAT_EMPHASIS[pulse.emphasis].sparkCount}
          away={side === "enemy" ? 1 : -1}
        />
      ) : (
        <HurtSparkBurst
          flashToken={pulse.sequence}
          colors={pulse.reactionColors ?? pulse.colors}
          {...(sparks ? { count: sparks.sparkCount, speed: sparks.sparkSpeed } : {})}
        />
      )}
    </>
  );
}

/** Light thrown onto the scene behind the portrait. */
export function PortraitImpactWave({ pulse }: { pulse: CombatImpactCue | null }) {
  if (!pulse || (!pulse.emphasis && !pulse.reactionColors)) return null;
  const color = pulse.reactionColors?.[0] ?? pulse.colors[0];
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
    </div>
  );
}
