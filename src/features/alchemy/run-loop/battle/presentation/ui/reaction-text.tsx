import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { useGameTranslation } from "@/components/use-game-translation";
import { REACTION_DEFINITIONS } from "@/lib/battle";
import { COMBAT_TEXT_BASE_SIZE_PX, REACTION_IMPACT } from "@/lib/game-constants";
import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import { getKeywordTextShineColors } from "@/lib/keyword-text-shine";
import { cn } from "@/lib/utils";
import { ShineText } from "../../../../shared/ui/shine-text";
import { CombatTextEntry } from "./combat-text-entry";
import type { ReactionAnnouncement } from "../../../../shared/types";

export function ReactionTextRail({ announcements }: { announcements: ReactionAnnouncement[] }) {
  const i18n = useGameTranslation();
  const staticMotion = useReducedMotionPreference();
  const size = announcements.some((announcement) => announcement.emphasized) ? REACTION_IMPACT.textSize : 1;
  const railRef = useRef<HTMLDivElement>(null);
  const [fontSize, setFontSize] = useState<number | undefined>();
  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail || announcements.length === 0) return;
    const fit = () => {
      if (rail.clientWidth <= 0) return;
      const base = Number.parseFloat(getComputedStyle(rail).fontSize);
      let fitted = base;
      for (const name of rail.querySelectorAll<HTMLElement>("[data-reaction]")) {
        const glyphs = name.firstElementChild as HTMLElement | null;
        if (!glyphs || glyphs.offsetWidth <= 0) continue;
        const current = Number.parseFloat(getComputedStyle(name).fontSize);
        const row = name.parentElement!;
        const payoff = row.querySelector<HTMLElement>("[data-reaction-payoff]");
        const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
        const contentWidth = glyphs.offsetWidth + (payoff?.offsetWidth ?? 0);
        fitted = Math.min(fitted, (current * Math.max(0, rail.clientWidth - gap) * 0.95) / contentWidth);
      }
      setFontSize((previous) => (previous !== undefined && Math.abs(previous - fitted) < 0.2 ? previous : fitted));
    };
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    observer?.observe(rail);
    if (rail.parentElement) observer?.observe(rail.parentElement);
    for (const name of rail.querySelectorAll<HTMLElement>("[data-reaction]")) {
      observer?.observe(name);
      if (name.firstElementChild) observer?.observe(name.firstElementChild);
    }
    document.fonts?.addEventListener("loadingdone", fit);
    return () => {
      observer?.disconnect();
      document.fonts?.removeEventListener("loadingdone", fit);
    };
  }, [announcements, i18n]);
  // The global reduced-motion duration override would otherwise start font-size
  // transitions on every descendant and feed intermediate widths back into fitting.
  return (
    <div
      ref={railRef}
      data-testid="reaction-text-rail"
      className="pointer-events-none relative z-40 flex w-full flex-col items-center gap-1 py-1 [&_*]:transition-none"
      style={{ fontSize: `calc(${COMBAT_TEXT_BASE_SIZE_PX * 1.1 * size}px * var(--content-scale, 1))` }}
    >
      {announcements.map((announcement) => (
        <div
          key={announcement.id}
          data-testid="reaction-announcement"
          data-announcement-id={announcement.id}
          data-target={announcement.target}
          data-first-shown-at={announcement.firstShownAt}
          className="flex w-full flex-col items-center gap-1 leading-tight font-bold tracking-wide [filter:drop-shadow(0_1px_2px_rgba(0,0,0,0.95))]"
        >
          {announcement.reactionIds.map((id) => {
            const definition = REACTION_DEFINITIONS[id];
            const colors = getKeywordTextShineColors(definition.keywords);
            return (
              <div
                key={id}
                className={cn(
                  "flex max-w-full items-center justify-center gap-2",
                  !staticMotion && "reaction-impact-accent",
                  !staticMotion && announcement.emphasized && "reaction-payoff-beat",
                )}
                style={
                  {
                    fontSize: fontSize ?? "inherit",
                    "--reaction-accent": colors[0],
                    "--reaction-secondary": colors[2] ?? colors[0],
                  } as CSSProperties
                }
              >
                <span
                  data-testid="reaction-text"
                  data-reaction={id}
                  className="block min-w-0 text-center whitespace-nowrap"
                >
                  <ShineText
                    colors={colors}
                    className={cn("reaction-text-shine", staticMotion && "reaction-text-static")}
                  >
                    {i18n.displayText(definition.text)}
                  </ShineText>
                </span>
                <div data-reaction-payoff={id} className="flex shrink-0 items-center justify-center">
                  {announcement.entries
                    .filter((entry) => entry.kind !== "notice" && entry.reactionId === id)
                    .map((entry) => (
                      <CombatTextEntry key={entry.id} entry={entry} staticMotion={staticMotion} />
                    ))}
                </div>
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
