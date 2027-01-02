import { useGameTranslation } from "@/components/use-game-translation";

import { getCompanionDescriptionLines, type CompanionDefinition, type CompanionDamageModifiers } from "@/lib/game-data";
import { useLayoutEffect, useRef, useState, type RefObject } from "react";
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
import { GroundImpact } from "./ground-impact";
import { CombatantStatusEffectPresentation } from "./combatant-status-effect-presentation";
import { drawFlightPicture } from "../../card-flight-picture";
import type { SummonOrigin } from "../../battle-presentation-store";
import type { ActiveCcKeyword } from "@/lib/battle";

/** Keyframes from the played card's place in the hand, or from above the slot when nothing was played. */
function landingKeyframes(element: HTMLElement, origin: SummonOrigin | null): Keyframe[] {
  const { contactMs, flightMs, endMs, hoverPx, hoverScale } = COMPANION_LANDING;
  const own = element.getBoundingClientRect();
  // The battle scene is scaled to fit the window; transforms are measured inside it.
  const scene = own.width / element.offsetWidth || 1;
  const hover = `translate(0, ${-hoverPx}px) scale(${hoverScale}) rotate(-4deg)`;
  const fromHand =
    origin && origin.rect.width > 0
      ? {
          transform: `translate(${(origin.rect.x + origin.rect.width / 2 - own.x - own.width / 2) / scene}px, ${
            (origin.rect.y + origin.rect.height - own.y - own.height) / scene
          }px) scale(${origin.rect.width / own.width}) rotate(${origin.rotation}deg)`,
          opacity: 1,
        }
      : { transform: hover, opacity: 0 };
  return [
    { ...fromHand, offset: 0, easing: "cubic-bezier(0.3, 0, 0.2, 1)" },
    { transform: hover, opacity: 1, offset: flightMs / endMs, easing: "ease-out" },
    {
      transform: `translate(0, ${-hoverPx - 8}px) scale(${hoverScale + 0.02}) rotate(-2deg)`,
      offset: (flightMs + 70) / endMs,
      easing: "cubic-bezier(0.7, 0, 1, 0.6)",
    },
    {
      transform: "scale(1.1, 0.88)",
      offset: contactMs / endMs,
      easing: "cubic-bezier(0.2, 0.7, 0.4, 1)",
    },
    {
      transform: "translate(0, -7px) scale(0.97, 1.04)",
      offset: (contactMs + 130) / endMs,
      easing: "cubic-bezier(0.5, 0, 0.6, 1)",
    },
    { transform: "scale(1.02, 0.98)", offset: (contactMs + 240) / endMs, easing: "ease-out" },
    { transform: "none", offset: (contactMs + 340) / endMs },
    { transform: "none", offset: 1 },
  ];
}

/** The hero's card gives a little as the weight lands beside it. */
function dipHero(companion: HTMLElement) {
  const { px, durationMs } = COMPANION_LANDING.heroDip;
  const hero = companion.closest("[data-battle-actor]")?.querySelector(".portrait-recoil");
  return hero?.animate?.(
    [
      { transform: "none", easing: "cubic-bezier(0.2, 0.7, 0.4, 1)" },
      { transform: `translate(0, ${px}px) rotate(0.5deg)`, offset: 0.2, easing: "ease-in-out" },
      { transform: `translate(0, ${-px * 0.3}px) rotate(-0.15deg)`, offset: 0.6, easing: "ease-in-out" },
      { transform: "none" },
    ],
    { duration: durationMs },
  );
}

function useCompanionLanding(ref: RefObject<HTMLDivElement | null>, summoned: boolean, origin: SummonOrigin | null) {
  const reducedMotion = useReducedMotionPreference();
  const active = summoned && !reducedMotion;
  const [stage, setStage] = useState<"arriving" | "landed" | "settled">("arriving");
  const [departure] = useState(origin);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!active || !element) return;
    const landing = element.animate?.(landingKeyframes(element, departure), {
      duration: COMPANION_LANDING.endMs,
    });
    let dip: Animation | undefined;
    const contact = window.setTimeout(() => {
      dip = dipHero(element);
      playBattleEvent("hitWeight", { volume: 0.6, rate: 0.92 });
      setStage("landed");
    }, COMPANION_LANDING.contactMs);
    const settle = window.setTimeout(() => setStage("settled"), COMPANION_LANDING.endMs);
    return () => {
      landing?.cancel();
      dip?.cancel();
      window.clearTimeout(contact);
      window.clearTimeout(settle);
    };
  }, [active, departure, ref]);
  return {
    active,
    arriving: active && stage === "arriving",
    landed: active && stage === "landed",
    settled: !active || stage === "settled",
  };
}

export function CompanionPanel({
  companion,
  compact = false,
  shaking = false,
  summoned = false,
  origin = null,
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
  /** The played card it was summoned from. */
  origin?: SummonOrigin | null;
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
  const landing = useCompanionLanding(triggerRef, summoned, origin);
  const pictureRef = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => drawFlightPicture(pictureRef.current, companion.art), [companion.art]);
  const resolvedShineColors = turnShineColors ?? getCompanionShineColors(companion);

  return (
    <div className="relative">
      <div
        ref={triggerRef}
        className={cn(landing.active ? "companion-land" : "companion-enter", "relative")}
        data-companion-arriving={landing.arriving || undefined}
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
            {landing.active && (
              <canvas
                ref={pictureRef}
                aria-hidden="true"
                className="absolute inset-0 aspect-[3/4] w-full rounded-shell-hero object-cover"
              />
            )}
            <img
              src={companion.art}
              alt={i18n.displayText(companion.title)}
              className="relative block aspect-[3/4] w-full rounded-shell-hero"
              loading="eager"
              decoding={summoned ? "sync" : "async"}
            />
          </Surface>
        </CombatantStatusEffectPresentation>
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
      {!landing.settled && <GroundImpact landed={landing.landed} color={resolvedShineColors[0]!} />}
    </div>
  );
}
