import { useGameTranslation } from "@/components/use-game-translation";
import { type CSSProperties, type ReactNode, useState } from "react";
import { Skull, Sparkles } from "lucide-react";
import type { KeywordId } from "@/lib/game-data";
import { keywordDefinitions } from "@/features/alchemy/shared/config/game-data-catalog";
import { cn } from "@/lib/utils";

import {
  DEATHS_DOOR_PLASMA_PAIR,
  getPlasmaColorPair,
  getPlasmaKeywordsForText,
  HASTE_PLASMA_PAIR,
  keywordIcons,
  getPlasmaColorPairFromColors,
} from "../../../../shared/config/index";
import { phoenixFeatherStatus } from "../../../../shared/config/phoenix-feather-status";
import type { PlasmaColorPair } from "@/lib/animation/plasma-colors";
import { augmentDefinitions } from "../../../../shared/augment-definitions";
import type { StatusChip } from "../../../../shared/types";
import { renderColoredKeywords } from "../../../../shared/ui/cards/card-description-ui";
import { renderMessage } from "../../../../shared/ui/localized-description";
import { KeywordTag } from "../../../../shared/ui/keyword-tag";
import { PortaledTooltip } from "../../../../shared/ui/tooltips/portaled-tooltip";
import { TooltipBody, TooltipHeader } from "../../../../shared/ui/tooltips/tooltip-panel";
import { ReactionHints } from "./reaction-hints";
import { useHoverVisible } from "../../../../shared/ui/use-hover-visible";

const STATUS_ICON_CLASS = "h-[calc(1.8225*var(--content-rem,1rem))] w-[calc(1.8225*var(--content-rem,1rem))]";

function StatusChipShell({
  ariaLabel,
  buttonClassName,
  icon,
  tooltip,
  plasmaColorPair,
  statusId,
  countDigits = 1,
}: {
  ariaLabel: string;
  buttonClassName?: string;
  icon: ReactNode;
  tooltip: ReactNode;
  plasmaColorPair?: PlasmaColorPair | null;
  statusId?: StatusChip["id"];
  /** Longer counts hang past the icon, so the chip reserves their extra digits. */
  countDigits?: number;
}) {
  useGameTranslation();
  const { triggerRef, visible, hoverProps } = useHoverVisible<HTMLButtonElement>();

  return (
    <div
      className="status-chip-pop relative flex items-center justify-center"
      style={
        countDigits > 1 ? { marginRight: `calc(${(countDigits - 1) * 11}px * var(--content-scale, 1))` } : undefined
      }
    >
      <button
        ref={triggerRef}
        type="button"
        className={cn("relative flex h-9 w-9 items-center justify-center", buttonClassName)}
        aria-label={ariaLabel}
        data-combat-status-id={statusId}
        {...hoverProps}
      >
        {icon}
      </button>
      <PortaledTooltip triggerRef={triggerRef} visible={visible} plasmaColorPair={plasmaColorPair}>
        {tooltip}
      </PortaledTooltip>
    </div>
  );
}

function StatusTooltip({
  labelNode,
  value,
  hideValue,
  valueColorClass,
  description,
  reactions,
}: {
  labelNode: ReactNode;
  value?: number;
  hideValue?: boolean | undefined;
  valueColorClass?: string;
  description: ReactNode;
  reactions?: StatusChip["reactions"];
}) {
  useGameTranslation();
  return (
    <>
      <div className="flex items-center justify-between gap-3">
        {labelNode}
        {value !== undefined && !hideValue ? (
          <span
            className={cn(
              "rounded-full border border-border/70 bg-stone-900/60 px-2.5 py-0.5 text-sm font-bold",
              valueColorClass,
            )}
          >
            {value}
          </span>
        ) : null}
      </div>
      <TooltipBody>
        <p>{description}</p>
      </TooltipBody>
      {reactions ? <ReactionHints reactions={reactions} /> : null}
    </>
  );
}

export function StatusIcon({ chip }: { chip: StatusChip }) {
  const i18n = useGameTranslation();
  const haste = chip.id === "haste";
  const phoenix = chip.id === "phoenixFeather";
  const augment = augmentDefinitions[chip.id as keyof typeof augmentDefinitions];
  const kw = chip.id as KeywordId;
  const special = haste ? HASTE_STATUS : phoenix ? phoenixFeatherStatus : augment;
  const definition = special ?? keywordDefinitions[kw];
  const Icon = special?.icon ?? keywordIcons[kw];
  if (!definition || !Icon) return null;
  const hideValue = Boolean(!haste && special && chip.hideValue);
  const counted = !phoenix && !hideValue && !chip.hideValue;
  const extendedControl = chip.value > 1 && (chip.id === "stunned" || chip.id === "frozen");
  const description = i18n.read(() =>
    extendedControl
      ? renderMessage({
          id: chip.id === "stunned" ? "battle.status.stunned-turns" : "battle.status.frozen-turns",
          template:
            chip.id === "stunned"
              ? "<keyword0>Stunned</keyword0> combatants skip their next {{count}} turns."
              : "<keyword0>Frozen</keyword0> combatants skip their next {{count}} turns.",
          values: { count: chip.value },
          slots: { keyword0: { keywordId: chip.id === "stunned" ? "stun" : "freeze" } },
        })
      : haste
        ? i18n.displayText(definition.description)
        : renderColoredKeywords(chip.description ?? definition.description),
  );
  const plasmaColorPair = haste
    ? HASTE_PLASMA_PAIR
    : phoenix
      ? getPlasmaColorPairFromColors(phoenixFeatherStatus.shineColors)
      : augment
        ? getPlasmaColorPair(getPlasmaKeywordsForText(`${augment.label} ${augment.description}`))
        : getPlasmaColorPair([kw]);
  return (
    <StatusChipShell
      statusId={chip.id}
      countDigits={counted ? String(chip.value).length : 1}
      ariaLabel={i18n.displayText(
        phoenix || hideValue
          ? definition.label
          : i18n.text("ui.status-icons.d1", "{{value0}} {{value1}}", {
              value0: i18n.displayText(definition.label),
              value1: i18n.displayText(chip.value),
            }),
      )}
      icon={
        <StatusFace value={chip.value} counted={counted} buildup={chip.buildup} colorClass={definition.colorClass}>
          <Icon className={cn(STATUS_ICON_CLASS, definition.colorClass)} />
        </StatusFace>
      }
      tooltip={
        <StatusTooltip
          labelNode={
            special ? (
              <TooltipHeader className="mb-0">{i18n.displayText(definition.label)}</TooltipHeader>
            ) : (
              <KeywordTag keywordId={kw} className="text-sm sm:text-base" />
            )
          }
          value={chip.value}
          hideValue={hideValue}
          valueColorClass={definition.colorClass}
          description={description}
          reactions={chip.reactions}
        />
      }
      plasmaColorPair={plasmaColorPair}
    />
  );
}

/** The amount sits on the icon, and a ring shows how close buildup is to landing. */
function StatusFace({
  value,
  counted,
  buildup,
  colorClass,
  children,
}: {
  value: number;
  counted: boolean;
  buildup?: number | undefined;
  colorClass: string;
  children: ReactNode;
}) {
  const [shown, setShown] = useState({ value, rose: false, token: 0 });
  if (shown.value !== value) setShown({ value, rose: value > shown.value, token: shown.token + 1 });
  const changed = shown.token > 0;
  return (
    <>
      {buildup === undefined ? null : (
        <span
          aria-hidden="true"
          data-status-buildup={buildup}
          className={cn("status-buildup-ring", colorClass)}
          style={{ "--status-buildup": buildup } as CSSProperties}
        />
      )}
      <span key={`icon-${shown.token}`} className={cn("flex", changed && shown.rose && "status-icon-up")}>
        {children}
      </span>
      {counted ? (
        <span
          key={`count-${shown.token}`}
          aria-hidden="true"
          data-status-count
          className={cn("status-count", changed && (shown.rose ? "status-count-up" : "status-count-down"))}
        >
          {value}
        </span>
      ) : null}
    </>
  );
}

const HASTE_STATUS = {
  label: "Haste",
  icon: Sparkles,
  colorClass: "text-fuchsia-300",
  description: "Haste grants an extra turn before enemies act.",
};

export function DeathsDoorStatusIcon({ remainingTurns }: { remainingTurns?: number | null }) {
  const i18n = useGameTranslation();
  return (
    <StatusChipShell
      ariaLabel={i18n.displayText(
        remainingTurns == null
          ? i18n.text("ui.status-icons.d2", "Death's Door")
          : i18n.text("battle.deaths-door-status", "Death's Door: {{count}} protected turns remaining", {
              count: remainingTurns,
            }),
      )}
      buttonClassName="rounded-full bg-red-950/70 text-red-200 ring-1 ring-red-400/60"
      icon={<Skull className={STATUS_ICON_CLASS} />}
      tooltip={
        <>
          <TooltipHeader>{i18n.text("ui.status-icons.1", "Death's Door")}</TooltipHeader>
          <TooltipBody>
            {remainingTurns != null && (
              <p>
                {i18n.text("battle.deaths-door-remaining", "{{count}} protected turns remaining.", {
                  count: remainingTurns,
                })}
              </p>
            )}
            <p>
              {i18n.text(
                "ui.status-icons.4",
                "Death's Door keeps you at 1 Health when taking fatal damage while protected.",
              )}
            </p>
            <p>{i18n.text("ui.status-icons.5", "Triggers once per combat.")}</p>
          </TooltipBody>
        </>
      }
      plasmaColorPair={DEATHS_DOOR_PLASMA_PAIR}
    />
  );
}
