import { useMemo } from "react";
import { Pipette } from "lucide-react";
import { useGameTranslation } from "@/components/use-game-translation";
import { preparePotionDistillation } from "@/lib/alchemist/brewing";
import type { BattleCard } from "@/lib/game-data";
import { collectionShellWidthClass } from "../../../shared/config";
import { FlankingPagination } from "../../../shared/ui/navigation";
import { getPagination } from "../../../shared/ui/pagination";
import { usePotionDrag } from "../use-potion-drag";
import { BrewPreparationFrame } from "./brew-preparation-frame";
import {
  BrewPreview,
  BrewResultSlot,
  DraggablePotionChoices,
  POTION_CHOICES_PER_PAGE,
  PotionSlot,
  type PotionChoice,
} from "./potion-preparation-slots";
import {
  preparationWidthClass,
  useBrewBack,
  useBrewPreparation,
  type BrewPreparationProps,
} from "./use-brew-preparation";

/** The Alchemist strengthens one owned Potion, shown beside its stronger result. */
export function DistillBrew(props: BrewPreparationProps) {
  const i18n = useGameTranslation();
  const { cards, selected, page, setPage, error, submitted, affordable, confirmRef, isLocked, ...brew } =
    useBrewPreparation("strengthen", props);
  const choices = useMemo(() => {
    const eligible: Array<PotionChoice & { distill: () => BattleCard }> = [];
    cards.forEach((card, index) => {
      const distill = preparePotionDistillation(card);
      if (distill) eligible.push({ card, index, distill });
    });
    return eligible;
  }, [cards]);
  const index = selected[0] ?? -1;
  const result = useMemo(() => choices.find((choice) => choice.index === index)?.distill(), [choices, index]);
  const drag = usePotionDrag({
    disabled: isLocked(),
    identity: cards,
    onDrop: (dropped) => {
      if (!isLocked() && choices.some((choice) => choice.index === dropped)) brew.select([dropped]);
    },
  });
  function back() {
    if (drag.cancel()) return;
    if (!submitted && selected.length) brew.clearSelection();
    else props.onBack();
  }
  useBrewBack(props.ref, back);
  const widthClass = preparationWidthClass("alchemist");
  const pagination = getPagination(choices.length, page, POTION_CHOICES_PER_PAGE);
  return (
    <BrewPreparationFrame
      variant="alchemist"
      emptyMessage={choices.length ? null : i18n.text("ui.brew-potion-panel.d4", "No eligible Potions.")}
      price={props.price}
      affordable={affordable}
      submitted={submitted}
      error={error}
      action={{
        label: i18n.text("ui.brew-potion-panel.d8", "Distill"),
        disabled: !result || !affordable || isLocked(),
        buttonRef: confirmRef,
        onClick: () => brew.confirm({ kind: "strengthen", index }),
      }}
      onBack={back}
      onContinue={props.onContinue}
    >
      <FlankingPagination
        page={pagination.page}
        totalPages={pagination.totalPages}
        onPageChange={setPage}
        className={collectionShellWidthClass}
      >
        <DraggablePotionChoices
          choices={choices}
          page={pagination.page}
          label={i18n.text("ui.brew-potion-panel.d1", "Choose a Potion")}
          widthClass={widthClass}
          selected={selected}
          submitted={submitted}
          drag={drag}
          onChoose={(chosen) => {
            if (!isLocked()) brew.select((previous) => (previous.includes(chosen) ? [] : [chosen]));
          }}
        />
      </FlankingPagination>
      <BrewPreview>
        <PotionSlot
          slot={0}
          card={cards[index]}
          widthClass={widthClass}
          dropClass={drag.dropTarget === 0 && "outline-amber-300"}
          filledLabel={i18n.text("brewing.clear-slot", "Remove Potion from slot {{slot}}", { slot: 1 })}
          emptyLabel={i18n.text("brewing.empty-slot", "Empty Potion slot {{slot}}", { slot: 1 })}
          submitted={submitted}
          onChange={() => {
            if (!submitted) brew.removeSelection();
          }}
        />
        <BrewResultSlot
          result={result}
          widthClass={widthClass}
          arrowClass="text-amber-300"
          emptyIcon={<Pipette className="h-10 w-10 text-amber-300" />}
        />
      </BrewPreview>
    </BrewPreparationFrame>
  );
}
