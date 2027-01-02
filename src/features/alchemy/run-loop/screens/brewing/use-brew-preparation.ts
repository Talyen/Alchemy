import { useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";
import { playUISound } from "@/lib/audio";
import type { BrewOperation } from "@/lib/alchemist/brewing";
import type { BattleCard } from "@/lib/game-data";
import { cn } from "@/lib/utils";
import { collectionTileWidthClass } from "../../../shared/config";
import { focusControl } from "../../../shared/ui/dialogs/focus-navigation";
import { captureBrew, type BrewTakeoff } from "./use-brew-reveal";
import { useCaptureEscapeCancel } from "../../../shared/ui/dialogs/use-modal-escape-dismiss";

export type BrewVariant = "campfire" | "alchemist";
export type BrewError = "deck" | "potion" | "brew";

export interface BrewPotionPanelHandle {
  back: () => void;
}

export interface BrewPreparationProps {
  ref?: Ref<BrewPotionPanelHandle> | undefined;
  deck: BattleCard[];
  offers: BattleCard[];
  price: number;
  gold: number;
  selectionSound: "selection" | "shopSelect";
  onConfirm: (operation: BrewOperation) => BattleCard | null;
  isProgressSavePending: () => boolean;
  onBack: () => void;
  onContinue?: (() => void) | undefined;
}

/** The Alchemist can show two rows of art, a header, cost, and actions together. */
export function preparationWidthClass(variant: BrewVariant): string {
  return variant === "alchemist"
    ? cn(collectionTileWidthClass, "max-w-[calc((100cqh_-_25*var(--content-rem,1rem))*0.375)]")
    : "w-[calc(12*var(--content-rem,1rem))]";
}

/** Selection and one-shot confirmation shared by every brewing operation. */
export function useBrewPreparation(
  kind: BrewOperation["kind"],
  { deck, offers, price, gold, selectionSound, onConfirm, isProgressSavePending }: BrewPreparationProps,
) {
  const [sources, setSources] = useState({ deck, offers });
  const [selected, setSelected] = useState<number[]>([]);
  const [page, setPage] = useState(0);
  /** The slot whose Potion choices are open. */
  const [openSlot, setOpenSlot] = useState<number | null>(null);
  const [error, setError] = useState<BrewError | null>(null);
  const [acceptedPotion, setAcceptedPotion] = useState<BattleCard | null>(null);
  const [takeoff, setTakeoff] = useState<BrewTakeoff | null>(null);
  const confirming = useRef(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const submitted = acceptedPotion !== null;
  const affordable = gold >= price;
  // An accepted brew keeps showing its original sources while the new deck saves.
  if (!submitted && (sources.deck !== deck || sources.offers !== offers)) {
    setSources({ deck, offers });
    setSelected([]);
    setPage(0);
    setError("deck");
    setOpenSlot(null);
  }
  useLayoutEffect(() => {
    if (selected.length === 1 && document.activeElement === document.body) focusControl(confirmRef.current);
  }, [selected]);

  function isLocked() {
    return submitted || isProgressSavePending();
  }
  function select(next: number[] | ((previous: number[]) => number[])) {
    playUISound(selectionSound);
    setError(null);
    setSelected(next);
  }
  /** Empty the slots but keep any message about the last attempt. */
  function removeSelection() {
    setSelected([]);
  }
  function clearSelection() {
    setSelected([]);
    setError(null);
  }
  function confirm(operation: BrewOperation) {
    if (confirming.current || openSlot !== null || !affordable || isLocked()) return;
    confirming.current = true;
    const captured = captureBrew(operation);
    const accepted = onConfirm(operation);
    if (accepted) {
      setTakeoff(captured);
      setAcceptedPotion(accepted);
    } else {
      confirming.current = false;
      setError(kind === "new" ? "potion" : "brew");
    }
  }
  return {
    cards: kind === "new" ? sources.offers : sources.deck,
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
    removeSelection,
    clearSelection,
    confirm,
  };
}

/** The screen's Back button and Escape step out of a preparation the same way. */
export function useBrewBack(ref: Ref<BrewPotionPanelHandle> | undefined, back: () => void) {
  useImperativeHandle(ref, () => ({ back }));
  useCaptureEscapeCancel(back);
}

/** Move focus to Continue once the accepted brew has saved and any reveal has ended. */
export function useContinueFocus(ready: boolean) {
  const continueRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    if (ready) focusControl(continueRef.current);
  }, [ready]);
  return continueRef;
}
