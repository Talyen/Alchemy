import type { ReactNode, Ref } from "react";
import { FlaskConical, MoveRight } from "lucide-react";
import { useGameTranslation } from "@/components/use-game-translation";
import type { BattleCard } from "@/lib/game-data";
import { cn } from "@/lib/utils";
import { BattleCardButton } from "../../../shared/ui/cards/card-button";
import { getCardDisplayTitle } from "../../../shared/ui/cards/card-description-ui";
import { SelectableCard } from "../../../shared/ui/cards/selectable-card";
import { Surface } from "../../../shared/ui/surface";
import type { usePotionDrag } from "../use-potion-drag";

export interface PotionChoice {
  card: BattleCard;
  index: number;
}

export const POTION_CHOICES_PER_PAGE = 4;

export function BrewPreview({ children }: { children: ReactNode }) {
  const i18n = useGameTranslation();
  return (
    <div
      className="flex flex-wrap items-center justify-center gap-4"
      aria-label={i18n.text("ui.brew-potion-panel.2", "Brew preview")}
    >
      {children}
    </div>
  );
}

/** One ingredient. Without `onFill`, an empty slot only shows where a Potion goes. */
export function PotionSlot({
  slot,
  card,
  widthClass,
  dropClass,
  filledLabel,
  emptyLabel,
  submitted,
  fillDisabled = false,
  suppressTooltip = false,
  buttonRef,
  onChange,
  onFill,
}: {
  slot: number;
  card: BattleCard | undefined;
  widthClass: string;
  /** Outline while a dragged Potion is over this slot. */
  dropClass?: string | false;
  filledLabel: string;
  emptyLabel: string;
  submitted: boolean;
  fillDisabled?: boolean;
  suppressTooltip?: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onChange: () => void;
  onFill?: () => void;
}) {
  const icon = <FlaskConical aria-hidden="true" className="h-10 w-10" />;
  return (
    <div
      className={cn(
        widthClass,
        "relative aspect-[3/4] shrink-0 rounded-shell-card",
        dropClass && cn("outline-2 outline-offset-4", dropClass),
      )}
      data-preparation-slot={slot}
    >
      {card ? (
        <BattleCardButton
          card={card}
          buttonRef={buttonRef}
          ariaLabel={filledLabel}
          className="h-full w-full"
          wrapperClassName="absolute inset-0"
          suppressTooltip={suppressTooltip}
          ariaDisabled={submitted}
          onClick={onChange}
        />
      ) : onFill ? (
        <Surface
          as="button"
          buttonRef={buttonRef}
          ariaLabel={emptyLabel}
          disabled={fillDisabled}
          onClick={onFill}
          className="absolute inset-0 flex h-full w-full items-center justify-center rounded-shell-card border border-dashed border-border bg-transparent text-muted-foreground hover:border-emerald-300 hover:text-emerald-300"
          clipContents={false}
        >
          {icon}
        </Surface>
      ) : (
        <div
          role="img"
          aria-label={emptyLabel}
          className="pointer-events-none absolute inset-0 flex h-full w-full items-center justify-center rounded-shell-card border border-dashed border-border text-muted-foreground"
        >
          {icon}
        </div>
      )}
    </div>
  );
}

export function BrewResultCard({ card }: { card: BattleCard }) {
  const i18n = useGameTranslation();
  return (
    <BattleCardButton
      card={card}
      ariaLabel={i18n.text("ui.brew-potion-panel.3", "Inspect brew result: {{value0}}", {
        value0: i18n.read(() => getCardDisplayTitle(card)),
      })}
      className="h-full w-full"
      wrapperClassName="absolute inset-0"
    />
  );
}

export function BrewResultSlot({
  result,
  widthClass,
  arrowClass,
  emptyIcon,
}: {
  result: BattleCard | null | undefined;
  widthClass: string;
  arrowClass: string;
  emptyIcon: ReactNode;
}) {
  return (
    <>
      <MoveRight aria-hidden="true" className={cn("h-9 w-9", arrowClass)} />
      <div className={cn(widthClass, "relative aspect-[3/4] shrink-0")}>
        {result ? (
          <BrewResultCard card={result} />
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0 flex h-full w-full items-center justify-center rounded-shell-card border border-dashed border-border"
          >
            {emptyIcon}
          </div>
        )}
      </div>
    </>
  );
}

/** One page of owned Potions that can be clicked or dragged onto a slot. */
export function DraggablePotionChoices({
  choices,
  page,
  label,
  widthClass,
  selected,
  submitted,
  drag,
  onChoose,
}: {
  choices: readonly PotionChoice[];
  page: number;
  label: string;
  widthClass: string;
  selected: readonly number[];
  submitted: boolean;
  drag: ReturnType<typeof usePotionDrag>;
  onChoose: (index: number) => void;
}) {
  const start = page * POTION_CHOICES_PER_PAGE;
  return (
    <div className="flex flex-wrap justify-center gap-5" role="group" aria-label={label}>
      {choices.slice(start, start + POTION_CHOICES_PER_PAGE).map(({ card, index }) => (
        <div
          key={index}
          data-potion-choice={index}
          className={cn(widthClass, "shrink-0 touch-none")}
          onPointerDown={(event) => drag.onPointerDown(index, event)}
          onPointerMove={drag.onPointerMove}
          onPointerUp={drag.onPointerUp}
          onPointerCancel={drag.onPointerCancel}
          onLostPointerCapture={drag.onLostPointerCapture}
          onClickCapture={drag.onClickCapture}
        >
          <div data-potion-movable className="relative">
            <SelectableCard
              card={card}
              chrome="shop"
              widthClass="w-full"
              suppressTooltip={drag.draggedIndex !== null}
              isSelected={selected.includes(index)}
              disabled={submitted}
              onSelect={() => onChoose(index)}
            />
          </div>
        </div>
      ))}
    </div>
  );
}
