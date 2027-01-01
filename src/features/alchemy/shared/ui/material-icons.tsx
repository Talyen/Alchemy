import { useGameTranslation } from "@/components/use-game-translation";

import { cn, formatLargeAmount } from "@/lib/utils";
import { useState, type CSSProperties } from "react";
import { LOOT_COUNT_IN } from "@/lib/game-constants";
import { useRollingNumber } from "./use-rolling-number";
import { materialLabels, type MaterialId } from "@/lib/homestead/types";
import {
  resourceGems,
  resourceFood,
  resourceGold,
  resourceHerbs,
  resourceHide,
  resourceIron,
  resourceStone,
  resourceWood,
} from "@/lib/game-data";

export type HomesteadResource = MaterialId | "gold";

const RESOURCE_ART_MAP: Record<HomesteadResource, string> = {
  wood: resourceWood,
  stone: resourceStone,
  iron: resourceIron,
  food: resourceFood,
  herbs: resourceHerbs,
  hide: resourceHide,
  gems: resourceGems,
  gold: resourceGold,
};

const RESOURCE_LABELS: Record<HomesteadResource, string> = {
  ...materialLabels,
  gold: "Gold",
};

export const matTextColor: Record<MaterialId, string> = {
  wood: "text-[#AC8E68]",
  stone: "text-[#8E8E93]",
  iron: "text-[#8CA2B8]",
  food: "text-[#FF9F0A]",
  herbs: "text-[#30D158]",
  hide: "text-[#D94F30]",
  gems: "text-[#0A84FF]",
};

export const matPillStyle: Record<MaterialId, string> = {
  wood: "bg-[#AC8E68]/15 border-[#AC8E68]/30",
  stone: "bg-[#8E8E93]/15 border-[#8E8E93]/30",
  iron: "bg-[#4C637A]/20 border-[#4C637A]/30",
  food: "bg-[#FF9F0A]/15 border-[#FF9F0A]/30",
  herbs: "bg-[#30D158]/15 border-[#30D158]/30",
  hide: "bg-[#D94F30]/15 border-[#D94F30]/30",
  gems: "bg-[#0A84FF]/15 border-[#0A84FF]/30",
};

export const goldTextColor = "text-[#D6B85A]";
export const goldPillStyle = "border-[#D6B85A]/30 bg-[#D6B85A]/15";

export type ResourceArtworkSize = "xs" | "sm" | "md" | "lg" | "xl";

const SIZE_CLASSES: Record<ResourceArtworkSize, string> = {
  xs: "h-3.5 w-3.5",
  sm: "h-4 w-4",
  md: "h-6 w-6",
  lg: "h-10 w-10",
  xl: "h-12 w-12",
};

export function HomesteadResourceArtwork({
  resource,
  size = "md",
  className,
  alt,
}: {
  resource: HomesteadResource;
  size?: ResourceArtworkSize | undefined;
  className?: string | undefined;
  alt?: string | undefined;
}) {
  const i18n = useGameTranslation();
  const artSrc = RESOURCE_ART_MAP[resource];
  const sizeClass = SIZE_CLASSES[size];

  return (
    <img
      src={artSrc}
      alt={i18n.displayText(alt ?? RESOURCE_LABELS[resource] ?? resource)}
      className={cn("shrink-0 object-contain select-none", sizeClass, className)}
      loading="eager"
      decoding="async"
      draggable={false}
    />
  );
}

// Fixed label size with ellipsis truncation. The eight built-in labels are short
// (Wood, Stone, Iron, Food, Herbs, Hide, Gems, Gold), so a single step plus
// `truncate` and a `title` tooltip covers overflow including long custom titles.
const RESOURCE_LABEL_CLASS = "text-xs tracking-wide sm:text-sm";
const RESOURCE_LABEL_CLASS_LARGE = "text-base tracking-wide";

export function ResourcePill({
  resource,
  title,
  amount,
  showsIncreasePrefix = false,
  fillsAvailableWidth = true,
  size = "md",
  countInDelayMs: requestedDelayMs,
  className,
}: {
  resource: HomesteadResource;
  title?: string | undefined;
  amount: number;
  showsIncreasePrefix?: boolean | undefined;
  fillsAvailableWidth?: boolean | undefined;
  size?: "md" | "lg" | undefined;
  countInDelayMs?: number | undefined;
  className?: string | undefined;
}) {
  const i18n = useGameTranslation();
  // Fixed for the life of the pill: switching markup after the count would rebuild the icon and blink it.
  const [countInDelayMs] = useState(requestedDelayMs);
  const countsIn = countInDelayMs !== undefined;
  const shownAmount = useRollingNumber(amount, countsIn ? countInDelayMs + LOOT_COUNT_IN.dropMs : undefined);
  const landed = countsIn && shownAmount === amount;
  const displayTitle = title ?? RESOURCE_LABELS[resource] ?? resource;
  const formattedAmount = formatLargeAmount(amount, i18n.locale);
  const displayedValue = showsIncreasePrefix ? `+${formattedAmount}` : formattedAmount;
  const large = size === "lg";
  const artwork = (
    <HomesteadResourceArtwork resource={resource} size={large ? "xl" : "lg"} className="drop-shadow-sm" />
  );

  return (
    <div
      data-loot={countsIn ? (landed ? "landed" : "counting") : undefined}
      style={countsIn ? ({ "--loot-delay": `${countInDelayMs}ms` } as CSSProperties) : undefined}
      className={cn(
        "flex min-w-0 items-center overflow-hidden rounded-xl border border-border/60 bg-card/65 shadow-sm backdrop-blur-sm transition-colors",
        large
          ? "min-h-[calc(64px*var(--content-scale,1))] gap-3.5 px-5 py-3"
          : "min-h-[calc(52px*var(--content-scale,1))] gap-2.5 px-3 py-2.5 sm:gap-3 sm:px-3.5",
        fillsAvailableWidth
          ? "w-full"
          : cn(
              "w-auto",
              large ? "min-w-[calc(192px*var(--content-scale,1))]" : "min-w-[calc(136px*var(--content-scale,1))]",
            ),
        countsIn && (resource === "gold" ? goldTextColor : matTextColor[resource]),
        className,
      )}
    >
      {countsIn ? (
        <span className="loot-artwork">
          {artwork}
          <span
            aria-hidden="true"
            className="loot-glint"
            style={{ maskImage: `url("${RESOURCE_ART_MAP[resource]}")` }}
          />
        </span>
      ) : (
        artwork
      )}
      <div className="flex min-w-0 flex-1 flex-col text-left leading-tight">
        <span
          title={i18n.displayText(displayTitle)}
          className={cn(
            "truncate font-medium whitespace-nowrap text-muted-foreground uppercase",
            large ? RESOURCE_LABEL_CLASS_LARGE : RESOURCE_LABEL_CLASS,
          )}
        >
          {i18n.displayText(displayTitle)}
        </span>
        <span
          title={displayedValue}
          data-final-value={countsIn ? displayedValue : undefined}
          className={cn(
            "font-bold tabular-nums",
            large ? "text-xl" : "text-lg",
            countsIn ? "loot-value" : "truncate text-foreground",
          )}
        >
          {countsIn && !landed ? (
            <>
              <span className="sr-only">{displayedValue}</span>
              <span aria-hidden="true" className={cn(shownAmount === 0 && "invisible")}>
                {`${showsIncreasePrefix ? "+" : ""}${formatLargeAmount(shownAmount, i18n.locale)}`}
              </span>
            </>
          ) : (
            displayedValue
          )}
        </span>
      </div>
    </div>
  );
}

export function MaterialInlineChip({
  material,
  label,
  className,
}: {
  material: HomesteadResource;
  label: string;
  className?: string | undefined;
}) {
  useGameTranslation();
  return (
    <span
      className={cn(
        "mx-1 inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 align-middle shadow-xs",
        "text-xs leading-none font-semibold",
        material === "gold" ? goldPillStyle : matPillStyle[material],
        material === "gold" ? goldTextColor : matTextColor[material],
        className,
      )}
    >
      <HomesteadResourceArtwork resource={material} size="xs" />
      <span className="leading-none">{label}</span>
    </span>
  );
}
