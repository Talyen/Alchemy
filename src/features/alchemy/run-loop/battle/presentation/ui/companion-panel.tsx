import { useGameTranslation } from "@/components/use-game-translation";

import { getCompanionDescriptionLines, type CompanionDefinition, type CompanionDamageModifiers } from "@/lib/game-data";
import { useEffect, useState, type CSSProperties } from "react";
import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { playBattleEvent } from "@/lib/audio";
import { COMPANION_LANDING } from "@/lib/game-constants";
import { cn } from "@/lib/utils";

import {
  battleCompanionWidthClass,
  cardHoverScaleClass,
  cardSurfaceClass,
  getCompanionShineColors,
  getPlasmaColorPairForCompanion,
} from "../../../../shared/config/index";
import { TooltipHeader } from "../../../../shared/ui/tooltips/tooltip-panel";
import { PortaledTooltip } from "../../../../shared/ui/tooltips/portaled-tooltip";
import { useHoverVisible } from "../../../../shared/ui/use-hover-visible";
import { DescriptionLines } from "../../../../shared/ui/cards/card-description-ui";
import { Surface } from "../../../../shared/ui/surface";
import { ArtTurnActiveBorder } from "./actor-panel-helpers";
import { HurtSparkBurst } from "./hurt-spark-burst";
import { CombatantStatusEffectPresentation } from "./combatant-status-effect-presentation";
import type { ActiveCcKeyword } from "@/lib/battle";

function useCompanionLanding(summoned: boolean) {
  const reducedMotion = useReducedMotionPreference();
  const active = summoned && !reducedMotion;
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!active) return;
    const contact = window.setTimeout(() => {
      playBattleEvent("hitWeight", { volume: 0.6, rate: 0.92 });
      setLanded(true);
    }, COMPANION_LANDING.contactMs);
    const settle = window.setTimeout(() => setLanded(false), COMPANION_LANDING.endMs);
    return () => {
      window.clearTimeout(contact);
      window.clearTimeout(settle);
    };
  }, [active]);
  return { active, landed };
}

export function CompanionPanel({
  companion,
  compact = false,
  shaking = false,
  summoned = false,
  damageBonus = 0,
  bondLevel = 0,
  descriptionLines,
  ccKeyword = null,
  turnActive = false,
  turnShineColors,
}: {
  companion: CompanionDefinition;
  compact?: boolean;
  shaking?: boolean;
  /** Joined during this fight, so it lands rather than fading in. */
  summoned?: boolean;
  damageBonus?: number | CompanionDamageModifiers;
  bondLevel?: number;
  descriptionLines?: string[];
  ccKeyword?: ActiveCcKeyword | null;
  turnActive?: boolean;
  turnShineColors?: readonly string[];
}) {
  const i18n = useGameTranslation();
  const {
    wrapperRef: triggerRef,
    visible,
    hoverProps,
  } = useHoverVisible({
    focusWithinGuard: true,
  });
  const landing = useCompanionLanding(summoned);
  const resolvedShineColors = turnShineColors ?? getCompanionShineColors(companion);

  return (
    <div
      ref={triggerRef}
      className={cn(landing.active ? "companion-land" : "companion-enter", "relative")}
      style={{ "--landing-delay": `${COMPANION_LANDING.delayMs}ms` } as CSSProperties}
      data-testid="active-companion"
      aria-label={i18n.text("ui.companion-panel.1", "Active companion: {{value0}}", {
        value0: i18n.displayText(companion.title),
      })}
      {...hoverProps}
    >
      <CombatantStatusEffectPresentation keyword={ccKeyword}>
        <Surface
          as="button"
          ariaLabel={i18n.text("ui.companion-panel.2", "Inspect {{value0}}", {
            value0: i18n.displayText(companion.title),
          })}
          clipContents={false}
          className={cn(
            "combatant-art relative",
            cardSurfaceClass,
            cardHoverScaleClass,
            turnActive && "combatant-turn-active",
            compact ? "w-[calc(11.1105*var(--content-rem,1rem))]" : battleCompanionWidthClass,
            "border border-border/80",
            shaking && "animate-shake",
          )}
        >
          <ArtTurnActiveBorder
            side="player"
            testId="turn-badge-companion"
            active={turnActive}
            shineColor={resolvedShineColors}
          />
          <img
            src={companion.art}
            alt={i18n.displayText(companion.title)}
            className="block aspect-[3/4] w-full rounded-shell-hero"
            loading="eager"
            decoding="async"
          />
        </Surface>
      </CombatantStatusEffectPresentation>
      {landing.landed && (
        <div
          aria-hidden="true"
          className="companion-landing pointer-events-none absolute inset-0"
          style={{ "--impact-color": resolvedShineColors[0] } as CSSProperties}
        >
          <span className="portrait-impact-ring rounded-shell-hero" />
          <span className="companion-landing-dust" />
          <HurtSparkBurst flashToken={1} colors={resolvedShineColors} count={34} speed={0.9} />
        </div>
      )}
      <PortaledTooltip
        triggerRef={triggerRef}
        visible={visible}
        plasmaColorPair={getPlasmaColorPairForCompanion(companion)}
      >
        <TooltipHeader>{i18n.displayText(companion.title)}</TooltipHeader>
        <DescriptionLines
          lines={descriptionLines ?? getCompanionDescriptionLines(companion, bondLevel, damageBonus)}
          idPrefix={`companion-${companion.id}`}
        />
      </PortaledTooltip>
    </div>
  );
}
