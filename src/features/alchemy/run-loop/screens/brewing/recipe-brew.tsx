import { useRef } from "react";
import { useGameTranslation } from "@/components/use-game-translation";
import { CardSelectionGrid } from "../../../shared/ui/cards/card-selection-grid";
import { SelectableCard } from "../../../shared/ui/cards/selectable-card";
import { BrewPotionChoiceOverlay } from "../brew-potion-choice-overlay";
import { BrewPreparationFrame } from "./brew-preparation-frame";
import { BrewPreview, PotionSlot } from "./potion-preparation-slots";
import {
  preparationWidthClass,
  useBrewBack,
  useBrewPreparation,
  type BrewPreparationProps,
} from "./use-brew-preparation";

/** Campfire recipes are free, so choosing one brews it. */
export function CampfireRecipeBrew(props: BrewPreparationProps) {
  const i18n = useGameTranslation();
  const { cards, page, setPage, error, submitted, affordable, isLocked, select, confirm } = useBrewPreparation(
    "new",
    props,
  );
  useBrewBack(props.ref, props.onBack);
  return (
    <BrewPreparationFrame
      variant="campfire"
      heading={i18n.text("ui.brew-potion-panel.d1", "Choose a Potion")}
      emptyMessage={cards.length ? null : i18n.text("ui.brew-potion-panel.d5", "No Potion recipes are available.")}
      price={props.price}
      affordable={affordable}
      submitted={submitted}
      error={error}
      onBack={props.onBack}
      onContinue={props.onContinue}
    >
      <CardSelectionGrid
        items={cards.map((card, index) => ({ card, index }))}
        pageSize={cards.length}
        page={page}
        onPageChange={setPage}
        renderItem={({ card, index }) => (
          <SelectableCard
            card={card}
            chrome="shop"
            isSelected={false}
            disabled={submitted}
            onSelect={() => {
              if (isLocked()) return;
              select([]);
              confirm({ kind: "new", offerIndex: index });
            }}
          />
        )}
      />
    </BrewPreparationFrame>
  );
}

/** The Alchemist sells the chosen recipe after a separate confirmation. */
export function AlchemistRecipeBrew(props: BrewPreparationProps) {
  const i18n = useGameTranslation();
  const slotRef = useRef<HTMLButtonElement>(null);
  const {
    cards,
    selected,
    openSlot,
    setOpenSlot,
    error,
    submitted,
    affordable,
    confirmRef,
    isLocked,
    select,
    confirm,
  } = useBrewPreparation("new", props);
  const offerIndex = selected[0] ?? -1;
  const recipe = cards[offerIndex];
  const choosing = openSlot !== null;
  function back() {
    if (choosing) setOpenSlot(null);
    else props.onBack();
  }
  useBrewBack(props.ref, back);
  function openChoices() {
    if (!isLocked()) setOpenSlot(0);
  }
  const chooseLabel = i18n.text("ui.brew-potion-panel.d1", "Choose a Potion");
  return (
    <>
      <BrewPreparationFrame
        variant="alchemist"
        emptyMessage={cards.length ? null : i18n.text("ui.brew-potion-panel.d5", "No Potion recipes are available.")}
        price={props.price}
        affordable={affordable}
        submitted={submitted}
        error={error}
        action={{
          label: i18n.text("shop.brewing.brew", "Brew"),
          disabled: choosing || !recipe || !affordable || isLocked(),
          buttonRef: confirmRef,
          onClick: () => confirm({ kind: "new", offerIndex }),
        }}
        onBack={back}
        onContinue={props.onContinue}
      >
        <BrewPreview>
          <PotionSlot
            slot={0}
            card={recipe}
            widthClass={preparationWidthClass("alchemist")}
            filledLabel={chooseLabel}
            emptyLabel={chooseLabel}
            submitted={submitted}
            fillDisabled={isLocked()}
            suppressTooltip={choosing}
            buttonRef={slotRef}
            onChange={openChoices}
            onFill={openChoices}
          />
        </BrewPreview>
      </BrewPreparationFrame>
      <BrewPotionChoiceOverlay
        open={choosing}
        offers={cards}
        onChoose={(index) => {
          if (isLocked()) return;
          select([index]);
          setOpenSlot(null);
        }}
        onClose={() => setOpenSlot(null)}
        returnFocusRef={slotRef}
      />
    </>
  );
}
