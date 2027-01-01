import { Fragment, useLayoutEffect, useMemo, useRef } from "react";
import { Merge, Plus } from "lucide-react";
import { useGameTranslation } from "@/components/use-game-translation";
import { tryCreateMixedPotion } from "@/lib/alchemist";
import { isPotionCard } from "@/lib/game-data";
import { cn } from "@/lib/utils";
import { focusControl } from "../../../shared/ui/dialogs/focus-navigation";
import { PaginationControls } from "../../../shared/ui/navigation";
import { getPagination } from "../../../shared/ui/pagination";
import { usePotionDrag } from "../use-potion-drag";
import { BrewContinueButton, BrewPreparationFrame } from "./brew-preparation-frame";
import {
  BrewPreview,
  BrewResultCard,
  BrewResultSlot,
  DraggablePotionChoices,
  POTION_CHOICES_PER_PAGE,
  PotionSlot,
  type PotionChoice,
} from "./potion-preparation-slots";
import { useBrewReveal } from "./use-brew-reveal";
import {
  preparationWidthClass,
  useBrewBack,
  useBrewPreparation,
  type BrewPreparationProps,
  type BrewVariant,
} from "./use-brew-preparation";

/** Combine two different owned Potions, choosing one slot at a time. */
export function MixBrew({ variant, ...props }: BrewPreparationProps & { variant: BrewVariant }) {
  const i18n = useGameTranslation();
  const {
    cards,
    selected,
    page,
    setPage,
    openSlot,
    setOpenSlot,
    error,
    acceptedPotion,
    takeoff,
    submitted,
    affordable,
    confirmRef,
    isLocked,
    select,
    confirm,
  } = useBrewPreparation("combine", props);
  const reveal = useBrewReveal(takeoff, acceptedPotion);
  const slotOne = useRef<HTMLButtonElement>(null);
  const slotTwo = useRef<HTMLButtonElement>(null);
  const focusAfterChoice = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (openSlot !== null || focusAfterChoice.current === null) return;
    focusControl(focusAfterChoice.current === 0 ? slotOne.current : slotTwo.current);
    focusAfterChoice.current = null;
  }, [openSlot, selected]);
  const potions = useMemo(() => {
    const owned: PotionChoice[] = [];
    cards.forEach((card, index) => {
      if (isPotionCard(card)) owned.push({ card, index });
    });
    return owned;
  }, [cards]);
  const first = selected[0] ?? -1;
  const second = selected[1] ?? -1;
  const result = useMemo(
    () => (first >= 0 && second >= 0 && first !== second ? tryCreateMixedPotion(cards[first], cards[second]) : null),
    [cards, first, second],
  );
  function place(index: number, slot: number) {
    if (isLocked() || !potions.some((potion) => potion.index === index)) return;
    select((previous) => {
      const next = [previous[0] ?? -1, previous[1] ?? -1];
      const other = 1 - slot;
      // Choosing the other slot's Potion swaps the two.
      if (next[other] === index) next[other] = next[slot]!;
      next[slot] = index;
      return next;
    });
    focusAfterChoice.current = slot;
    setOpenSlot(null);
  }
  const drag = usePotionDrag({ disabled: isLocked(), identity: cards, onDrop: place });
  function back() {
    if (drag.cancel()) return;
    if (openSlot !== null) {
      focusAfterChoice.current = openSlot;
      setOpenSlot(null);
    } else props.onBack();
  }
  useBrewBack(props.ref, back);
  function openChoices(slot: number) {
    if (isLocked()) return;
    setOpenSlot(slot);
    setPage(0);
  }
  const widthClass = preparationWidthClass(variant);
  if (acceptedPotion) {
    return (
      <div
        data-potion-preparation
        className={cn("flex w-full flex-col items-center gap-6", !takeoff && "screen-fade-in")}
      >
        <div
          ref={reveal.ref}
          inert={reveal.revealing}
          data-ceremony={reveal.card}
          className={cn(widthClass, "relative aspect-[3/4]", !takeoff && "reward-choice reward-choice-selected")}
        >
          <BrewResultCard card={acceptedPotion} />
        </div>
        <div data-ceremony={reveal.rest}>
          <BrewContinueButton
            ready={props.onContinue !== undefined && !reveal.revealing && !props.isProgressSavePending()}
            onContinue={props.onContinue}
          />
        </div>
      </div>
    );
  }
  const choices = openSlot === null ? potions : potions.filter((potion) => potion.index !== selected[1 - openSlot]);
  const pagination = getPagination(choices.length, page, POTION_CHOICES_PER_PAGE);
  return (
    <BrewPreparationFrame
      variant={variant}
      {...(variant === "campfire" && { heading: i18n.text("ui.brew-potion-panel.d2", "Mix Potion") })}
      emptyMessage={potions.length ? null : i18n.text("ui.brew-potion-panel.d6", "Two eligible Potions required.")}
      price={props.price}
      affordable={affordable}
      submitted={submitted}
      error={error}
      action={{
        label: i18n.text("ui.brew-potion-panel.d7", "Mix"),
        disabled: openSlot !== null || !result || !affordable || isLocked(),
        buttonRef: confirmRef,
        onClick: () => confirm({ kind: "combine", indices: [first, second] }),
      }}
      onBack={back}
      onContinue={props.onContinue}
    >
      <BrewPreview>
        {[first, second].map((index, slot) => (
          <Fragment key={slot}>
            {slot === 1 && <Plus aria-hidden="true" className="h-6 w-6 text-muted-foreground" />}
            <PotionSlot
              slot={slot}
              card={cards[index]}
              widthClass={widthClass}
              dropClass={drag.dropTarget === slot && "outline-violet-300"}
              filledLabel={i18n.text("brewing.change-slot", "Change Potion in slot {{slot}}", { slot: slot + 1 })}
              emptyLabel={i18n.text("brewing.choose-slot", "Choose Potion for slot {{slot}}", { slot: slot + 1 })}
              submitted={submitted}
              fillDisabled={isLocked()}
              buttonRef={slot === 0 ? slotOne : slotTwo}
              onChange={() => openChoices(slot)}
              onFill={() => openChoices(slot)}
            />
          </Fragment>
        ))}
        <BrewResultSlot
          result={result}
          widthClass={widthClass}
          arrowClass="text-violet-300"
          emptyIcon={<Merge className="h-10 w-10 text-violet-300" />}
        />
      </BrewPreview>
      {openSlot !== null && (
        <div className="flex flex-col items-center gap-3">
          {choices.length ? (
            <DraggablePotionChoices
              choices={choices}
              page={pagination.page}
              label={i18n.text("brewing.choose-slot", "Choose Potion for slot {{slot}}", { slot: openSlot + 1 })}
              widthClass={widthClass}
              selected={selected}
              submitted={submitted}
              drag={drag}
              onChoose={(index) => place(index, openSlot)}
            />
          ) : (
            <p role="status">{i18n.text("ui.brew-potion-panel.d4", "No eligible Potions.")}</p>
          )}
          <PaginationControls page={pagination.page} totalPages={pagination.totalPages} onPageChange={setPage} />
        </div>
      )}
    </BrewPreparationFrame>
  );
}
