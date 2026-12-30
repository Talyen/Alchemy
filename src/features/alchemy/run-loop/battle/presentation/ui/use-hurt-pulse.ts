import { useEffect, useRef, useState } from "react";

import type { CombatImpactCue } from "../../../../shared/types";
import { COMBAT_EMPHASIS, HURT_FLASH_DURATION_MS, HURT_SPARK_DURATION_MS, REACTION_IMPACT } from "@/lib/game-constants";

const HURT_VFX_DURATION_MS = Math.max(HURT_FLASH_DURATION_MS, HURT_SPARK_DURATION_MS);

export function impactVfxDurationMs(cue: CombatImpactCue) {
  if (cue.emphasis) return COMBAT_EMPHASIS[cue.emphasis].vfxMs;
  return cue.reactionColors ? REACTION_IMPACT.vfxMs : HURT_VFX_DURATION_MS;
}

export function useImpactPulse(impactCue: CombatImpactCue | null) {
  const [pulse, setPulse] = useState<CombatImpactCue | null>(null);
  const prevSequenceRef = useRef(impactCue?.sequence ?? 0);

  useEffect(() => {
    if (!impactCue) {
      prevSequenceRef.current = 0;
      return;
    }
    if (impactCue.sequence <= prevSequenceRef.current) return;
    prevSequenceRef.current = impactCue.sequence;
    setPulse(impactCue);
    const timer = window.setTimeout(() => setPulse(null), impactVfxDurationMs(impactCue));
    return () => clearTimeout(timer);
  }, [impactCue]);

  const activePulse = impactCue ? pulse : null;
  return { pulse: activePulse, sparksOverflow: activePulse !== null };
}
