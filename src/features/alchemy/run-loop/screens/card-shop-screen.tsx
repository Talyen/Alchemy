import { useGameTranslation } from "@/components/use-game-translation";

import { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";

import type { BattleCard } from "@/lib/game-data";

import { GoldDisplay } from "../../shared/ui/display-elements";
import { RemoveCardPanel } from "../../shared/ui/remove-card-panel";
import { ScreenHeaderRow, ScreenShell } from "../../shared/ui/layout-components";
import { ServiceButton } from "../shop/ui/service-button";
import { ShopShelf, type ShopShelfProps } from "./shop-shelf";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { resolveGameDelay } from "@/lib/animation/game-timer";
import { CARD_BURN_MOTION } from "@/lib/game-constants";
import { FadeSlot, useHeldWhile } from "../../shared/ui/use-fade";

export function CardShopScreen({
  gold,
  runDeck,
  removeUsed,
  removePrice,
  onRemoveCard,
  isProgressSavePending = () => false,
  ...shelf
}: ShopShelfProps<"card"> & {
  runDeck: BattleCard[];
  removeUsed: boolean;
  removePrice: number;
  onRemoveCard: (cardIndex: number) => boolean;
}) {
  const i18n = useGameTranslation();
  const [removeMode, setRemoveMode] = useState(false);
  const [removeError, setRemoveError] = useState("");
  // The removal is already committed; hold its picker while the card burns.
  const [burning, setBurning] = useState(false);
  const pickerDeck = useHeldWhile(!burning, runDeck);
  const pickerGold = useHeldWhile(!burning, gold);

  useEffect(() => {
    if (!burning) return;
    const timeout = window.setTimeout(() => {
      setRemoveMode(false);
      setBurning(false);
    }, resolveGameDelay(CARD_BURN_MOTION.holdMs));
    return () => window.clearTimeout(timeout);
  }, [burning]);

  return (
    <FadeSlot swapKey={removeMode ? "remove" : "browse"} className="h-full w-full">
      {removeMode ? (
        <div inert={burning} className="flex h-full min-h-0 w-full items-center justify-center px-5 py-7">
          {/* Bound the two-row fitting area in content units while keeping short-window controls reachable. */}
          <ScreenShell className="h-full max-h-[calc(70*var(--content-rem,1rem))] gap-6 overflow-hidden">
            <ScreenHeaderRow
              title={i18n.text("ui.card-shop-screen.1", "Remove Card")}
              trailing={<GoldDisplay gold={pickerGold} />}
            />
            {removeError && <p role="alert">{i18n.displayText(removeError)}</p>}
            <RemoveCardPanel
              runDeck={pickerDeck}
              gold={pickerGold}
              removePrice={removePrice}
              fitHeight
              onConfirm={(index) => {
                if (isProgressSavePending()) return false;
                const removed = onRemoveCard(index);
                if (removed) {
                  setRemoveError("");
                  if (shouldReduceMotion()) setRemoveMode(false);
                  else setBurning(true);
                } else setRemoveError("Could not remove this card. Check your Gold and choose a card again.");
                return removed;
              }}
              onCancel={() => {
                setRemoveError("");
                setRemoveMode(false);
              }}
            />
          </ScreenShell>
        </div>
      ) : (
        <ShopShelf
          {...shelf}
          kind="card"
          title={i18n.text("ui.card-shop-screen.2", "Card Shop")}
          gold={gold}
          isProgressSavePending={isProgressSavePending}
          extraServices={
            <ServiceButton
              icon={Trash2}
              label={i18n.text("ui.card-shop-screen.3", "Remove Card")}
              cost={removePrice}
              disabled={runDeck.length === 0 || gold < removePrice}
              disabledMessage={
                runDeck.length === 0
                  ? i18n.text("shop.no-remove", "No Cards to Remove")
                  : i18n.text("shop.not-enough-gold", "Not Enough Gold")
              }
              used={removeUsed}
              soldOutText={i18n.text("ui.card-shop-screen.attr1", "Remove Card - Sold Out")}
              onClick={() => {
                setRemoveMode(true);
              }}
            />
          }
        />
      )}
    </FadeSlot>
  );
}
