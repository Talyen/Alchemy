import { useGameTranslation } from "@/components/use-game-translation";

import { memo, useId, useMemo } from "react";

import { chunkIntoRows, keywordDefinitions, talentArt, type KeywordId } from "@/lib/game-data";
import { ShineBorder } from "@/components/ui/shine-border";
import { cn } from "@/lib/utils";
import {
  cardInteractiveGlowClass,
  cardShineFrameClass,
  cardSurfaceClass,
  keywordIcons,
  SHINE_PALETTES,
} from "../../shared/config";

import { Surface } from "../../shared/ui/surface";
import { useInteractiveCard } from "../../shared/ui/use-interactive-card";

const OVERVIEW_ROW_SIZE = 7;

interface TalentPortraitCardProps {
  keywordId: KeywordId;
  hasUnspent: boolean;
  onSelectKeyword: (keywordId: KeywordId) => void;
  onHoverKeyword?: ((keywordId: KeywordId | null) => void) | undefined;
}

const TalentPortraitCard = memo(function TalentPortraitCard({
  keywordId,
  hasUnspent,
  onSelectKeyword,
  onHoverKeyword,
}: TalentPortraitCardProps) {
  const i18n = useGameTranslation();
  const unspentDescriptionId = useId();
  const definition = keywordDefinitions[keywordId];
  const art = talentArt[keywordId];

  const { onHoverStart, onHoverEnd, shimmerActive, shimmerToken } = useInteractiveCard("talent-overview", keywordId);

  const Icon = keywordIcons[keywordId];

  return (
    <div className="relative flex flex-col items-center">
      <button
        type="button"
        aria-label={i18n.text("ui.talent-overview-grid.1", "Select {{value0}} Talents", {
          value0: i18n.displayText(definition.label),
        })}
        aria-describedby={hasUnspent ? unspentDescriptionId : undefined}
        onMouseEnter={() => {
          onHoverStart();
          onHoverKeyword?.(keywordId);
        }}
        onMouseLeave={() => {
          onHoverEnd();
          onHoverKeyword?.(null);
        }}
        onFocus={() => {
          onHoverStart();
          onHoverKeyword?.(keywordId);
        }}
        onBlur={() => {
          onHoverEnd();
          onHoverKeyword?.(null);
        }}
        onClick={() => {
          onSelectKeyword(keywordId);
        }}
        className="group relative flex cursor-pointer flex-col items-center focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
      >
        <Surface
          as="div"
          shimmerActive={shimmerActive}
          shimmerToken={shimmerToken}
          shimmerRounded="rounded-shell-hero"
          className={cn(
            cardSurfaceClass,
            "aspect-[3/4] w-[calc(10.26*var(--content-rem,1rem))] max-w-44 border border-border/80 shadow-md",
            cardInteractiveGlowClass,
            hasUnspent && cardShineFrameClass,
          )}
          overlay={
            hasUnspent ? (
              <ShineBorder shineColor={SHINE_PALETTES.gold} borderWidth={2} duration={8} className="z-20" />
            ) : undefined
          }
        >
          {art ? (
            <img
              src={art}
              alt={i18n.displayText(definition.label)}
              decoding="async"
              className="pointer-events-none h-full w-full rounded-shell-hero object-cover select-none"
              draggable={false}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center rounded-shell-hero bg-background/40">
              <Icon aria-hidden="true" className={cn("size-12", definition.colorClass)} />
            </div>
          )}
        </Surface>

        <div className="mt-1.5 flex max-w-full items-center justify-center gap-2.5">
          <span className="truncate text-center font-sans text-base font-bold tracking-wide text-foreground/90 transition-colors group-hover:text-gold-light sm:text-lg">
            {i18n.displayText(definition.label)}
          </span>
          {hasUnspent ? (
            <span id={unspentDescriptionId} className="sr-only">
              {i18n.text("ui.talent-overview-grid.2", "Unspent Talent Points")}
            </span>
          ) : null}
        </div>
      </button>
    </div>
  );
});

export interface TalentOverviewGridProps {
  keywordIds: KeywordId[];
  unspentPointsByKeyword: ReadonlyMap<KeywordId, number>;
  onSelectKeyword: (keywordId: KeywordId) => void;
  onHoverKeyword?: ((keywordId: KeywordId | null) => void) | undefined;
}

export function TalentOverviewGrid({
  keywordIds,
  unspentPointsByKeyword,
  onSelectKeyword,
  onHoverKeyword,
}: TalentOverviewGridProps) {
  useGameTranslation();
  const rows = useMemo(() => chunkIntoRows(keywordIds, OVERVIEW_ROW_SIZE), [keywordIds]);

  return (
    <div className="flex w-full flex-col items-center justify-center gap-y-3 sm:gap-y-3.5">
      {rows.map((rowKeywords, rowIndex) => (
        <div key={rowIndex} className="flex flex-wrap items-center justify-center gap-3 sm:gap-3.5 md:gap-4">
          {rowKeywords.map((kw) => (
            <TalentPortraitCard
              key={kw}
              keywordId={kw}
              hasUnspent={(unspentPointsByKeyword.get(kw) ?? 0) > 0}
              onSelectKeyword={onSelectKeyword}
              onHoverKeyword={onHoverKeyword}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
