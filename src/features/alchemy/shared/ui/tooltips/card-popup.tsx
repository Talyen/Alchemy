import { useGameTranslation } from "@/components/use-game-translation";

import { type ReactNode, type RefObject } from "react";

import type { BattleCard } from "@/lib/game-data";
import type { PlasmaColorPair } from "@/lib/animation/plasma-colors";

import { DescriptionLines } from "../cards/card-description-ui";
import { PortaledTooltip } from "./portaled-tooltip";
import { TooltipBody, TooltipChip, TooltipHeader, TooltipSubheader } from "./tooltip-panel";

export function DetailPopup({
  idPrefix,
  title,
  subtitle,
  chip,
  descriptionLines,
  descriptionNodes,
  newLineIndices,
  card,
  notice,
  padding,
  ...tooltipProps
}: {
  idPrefix: string;
  title: ReactNode;
  subtitle?: string | undefined;
  chip?: string | undefined;
  descriptionLines: string[];
  descriptionNodes?: ReactNode[] | undefined;
  newLineIndices?: ReadonlySet<number> | undefined;
  card?: Pick<BattleCard, "effects" | "description"> | undefined;
  /** Why the item cannot be used right now; keeps the reason inside the item's own tooltip. */
  notice?: string | undefined;
  triggerRef: RefObject<HTMLElement | null>;
  visible: boolean;
  padding?: number | undefined;
  plasmaColorPair?: PlasmaColorPair | null | undefined;
}) {
  const i18n = useGameTranslation();
  return (
    <PortaledTooltip
      {...tooltipProps}
      {...(padding !== undefined ? { padding } : {})}
      className="rounded-shell-tooltip"
    >
      <TooltipHeader className={chip ? "flex flex-wrap items-center gap-2" : undefined}>
        {title}
        {chip ? <TooltipChip className="shrink-0 whitespace-nowrap">{chip}</TooltipChip> : null}
      </TooltipHeader>
      {subtitle ? <TooltipSubheader className="mt-1">{subtitle}</TooltipSubheader> : null}
      <DescriptionLines
        lines={descriptionLines}
        idPrefix={idPrefix}
        newLineIndices={newLineIndices}
        {...(card ? { card } : {})}
      />
      {descriptionNodes?.map((node, i) => (
        <TooltipBody key={i}>{i18n.displayText(node)}</TooltipBody>
      ))}
      {notice ? <p className="mt-3 text-sm text-warning">{notice}</p> : null}
    </PortaledTooltip>
  );
}
