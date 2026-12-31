import { useState, type CSSProperties } from "react";
import { GameMessage } from "@/components/localization";
import { useGameTranslation } from "@/components/use-game-translation";
import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";
import {
  getTalentKeywordProgress,
  keywordDefinitions,
  type KeywordId,
} from "@/features/alchemy/shared/config/game-data-catalog";
import { keywordIcons } from "@/features/alchemy/shared/config";
import { useTalentXpReplay } from "./use-talent-xp-replay";

export function KeywordProgressCard({
  kw,
  totalXP,
  animate,
  size = "md",
  gainedXP = 0,
  order = 0,
}: {
  kw: KeywordId;
  totalXP: number;
  gainedXP?: number | undefined;
  order?: number;
  animate: boolean;
  size?: "md" | "lg";
}) {
  const i18n = useGameTranslation();
  const { progressPercent } = getTalentKeywordProgress(totalXP, 0);
  const Icon = keywordIcons[kw];
  const def = keywordDefinitions[kw];
  const large = size === "lg";
  // Only the first reveal replays: cards added later by Show all are already settled.
  const [replays] = useState(() => !animate && gainedXP > 0);
  const {
    barRef,
    level: displayLevel,
    levelsGained,
  } = useTalentXpReplay({ totalXP, gainedXP, enabled: replays, order });

  return (
    <div
      className={cn(
        "relative rounded-shell-compact border border-border/70 text-left surface-muted",
        large ? "p-4" : "p-3",
      )}
      style={{ "--level-color": def?.shineColors?.[0] ?? "var(--color-gold-light)" } as CSSProperties}
    >
      {levelsGained > 0 ? <span key={levelsGained} aria-hidden="true" className="talent-level-flash" /> : null}
      <div className="flex items-center justify-between gap-2">
        <div className={cn("flex min-w-0 items-center font-semibold", large ? "gap-2 text-lg" : "gap-1.5 text-base")}>
          {Icon ? <Icon className={cn("shrink-0", def?.colorClass)} /> : null}
          <span className={cn("min-w-0 [overflow-wrap:anywhere]", def?.colorClass)}>
            {i18n.displayText(def?.label ?? kw)}
          </span>
        </div>
        <span
          key={levelsGained}
          className={cn(
            large ? "text-lg" : "text-base",
            "shrink-0 font-semibold whitespace-nowrap",
            def?.colorClass,
            levelsGained > 0 && "talent-level-pop",
          )}
        >
          <GameMessage
            id="ui.keyword-progress-card.s1"
            defaultValue="Lv <part0/>"
            parts={{ part0: i18n.displayText(displayLevel) }}
          />
        </span>
      </div>
      <Progress
        ref={barRef}
        aria-label={i18n.text("ui.keyword-progress-card.2", "{{value0}} level {{value1}} progress", {
          value0: i18n.displayText(def?.label ?? kw),
          value1: i18n.displayText(displayLevel),
        })}
        size="sm"
        value={animate || replays ? progressPercent : 0}
        className={cn("h-1.5", large ? "mt-2.5" : "mt-2")}
        fillStyle={{
          transition: animate && !replays ? "width 1000ms ease-out" : "none",
          backgroundColor: def?.shineColors?.[0] ?? undefined,
        }}
      />
    </div>
  );
}
