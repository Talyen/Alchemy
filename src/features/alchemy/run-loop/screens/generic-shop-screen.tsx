import { useGameTranslation } from "@/components/use-game-translation";

import { Fragment, useState, type ReactNode } from "react";
import { bodyTextClass } from "@/features/alchemy/shared/config";
import { RefreshShopServiceButton, ShopBrowseOfferings, ShopBrowseShell } from "./shop-browse-shell";

function shopOfferingsSwapKey(slotKeys: readonly string[], refreshesLeft: number): string {
  return `${refreshesLeft}:${slotKeys.join("|")}`;
}

export interface GenericShopScreenProps<T> {
  title: string;
  gold: number;
  items: T[];
  refreshesLeft: number;
  refreshPrice: number;
  purchasedSlotKeys: string[];
  getSlotKey: (item: T, index: number) => string;
  getPrice: (item: T) => number;
  onBuy: (slotKey: string) => boolean;
  onRefresh: () => void;
  onContinue: () => void;
  isProgressSavePending?: () => boolean;
  extraServices?: ReactNode;
  /** Replaces the services when nothing is left to offer or refresh. */
  emptyMessage?: string;
  renderItem: (item: T, price: number, purchased: boolean, onBuy: () => void) => ReactNode;
}

export function GenericShopScreen<T>({
  title,
  gold,
  items,
  refreshesLeft,
  refreshPrice,
  purchasedSlotKeys,
  getSlotKey,
  getPrice,
  onBuy,
  onRefresh,
  onContinue,
  isProgressSavePending = () => false,
  extraServices,
  emptyMessage,
  renderItem,
}: GenericShopScreenProps<T>) {
  const i18n = useGameTranslation();
  const shelfKey = shopOfferingsSwapKey(
    items.map((it, i) => getSlotKey(it, i)),
    refreshesLeft,
  );
  const [failedShelf, setFailedShelf] = useState<string | null>(null);
  return (
    <ShopBrowseShell title={title} gold={gold}>
      {failedShelf === shelfKey && (
        <p role="alert" className="text-center">
          {i18n.text(
            "ui.generic-shop-screen.1",
            "Could not complete this purchase. Check the current stock, price, and your Gold, then try again.",
          )}
        </p>
      )}
      <ShopBrowseOfferings
        swapKey={shelfKey}
        onLeave={onContinue}
        services={
          emptyMessage && items.length === 0 ? (
            <p role="status" className={bodyTextClass}>
              {i18n.displayText(emptyMessage)}
            </p>
          ) : (
            <>
              {extraServices}
              <RefreshShopServiceButton
                gold={gold}
                refreshesLeft={refreshesLeft}
                refreshPrice={refreshPrice}
                onRefresh={onRefresh}
              />
            </>
          )
        }
      >
        {items.map((item, i) => {
          const slotKey = getSlotKey(item, i);
          const purchased = purchasedSlotKeys.includes(slotKey);
          const price = getPrice(item);
          return (
            <Fragment key={slotKey}>
              {i18n.displayText(
                renderItem(item, price, purchased, () => {
                  if (!isProgressSavePending()) setFailedShelf(onBuy(slotKey) ? null : shelfKey);
                }),
              )}
            </Fragment>
          );
        })}
      </ShopBrowseOfferings>
    </ShopBrowseShell>
  );
}
