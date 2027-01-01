import { useGameTranslation } from "@/components/use-game-translation";

import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";

import { playUISound } from "@/lib/audio";
import { ITEM_HOP } from "@/lib/game-constants";
import { text } from "@/lib/localization/runtime";
import { type BattleCard, type TrinketEntry } from "@/lib/game-data";
import type { GearInstance } from "@/lib/gear";
import { getGearInstanceTitle } from "@/lib/gear";
import { cn } from "@/lib/utils";
import {
  cardInteractiveGlowClass,
  getTileWidthClass,
  getCardInspectionShineColors,
  getTrinketShineColors,
} from "../../../shared/config";
import { BattleCardButton } from "../../../shared/ui/cards/card-button";
import { getCardDisplayTitle } from "../../../shared/ui/cards/card-description-ui";
import { GearTile, TrinketTile } from "../../../shared/ui/collection-art-tiles";
import { DisabledTooltip } from "../../../shared/ui/tooltips/disabled-tooltip";
import { flyCardToDeck } from "../../../shared/ui/fly-card-to-deck";
import { useLatestRef } from "../../../shared/ui/use-latest-ref";
import { hopGear, hopTrinket } from "../../../shared/ui/collect-hop";
import { ShopPriceChip } from "./purchasable-shop-tile";

interface BasePurchasableProps {
  price: number;
  gold: number;
  purchased: boolean;
  onBuy: () => void;
}

function getShopItemAriaLabel(title: string, price: number, purchased: boolean, canAfford: boolean): string {
  return purchased
    ? text("shop.item-purchased", "{{title}}. Purchased", { title })
    : canAfford
      ? text("shop.buy", "Buy {{title}} for {{price}} Gold", { title, price })
      : text("shop.buy-unaffordable", "Buy {{title}} for {{price}} Gold. Not enough Gold", {
          title,
          price,
        });
}

interface MediaControls {
  canPurchase: boolean;
  label: string;
  chip: ReactNode;
}

function PurchasableFrame({
  title,
  price,
  gold,
  purchased,
  renderMedia,
  frameRef,
}: Omit<BasePurchasableProps, "onBuy"> & {
  frameRef?: Ref<HTMLDivElement>;
  title: string;
  renderMedia: (controls: MediaControls) => ReactNode;
}) {
  const i18n = useGameTranslation();
  const canAfford = gold >= price;
  const canPurchase = !purchased && canAfford;
  return (
    <div ref={frameRef} className={cn("relative flex flex-col items-center text-center", purchased && "opacity-50")}>
      <DisabledTooltip
        show={!purchased && !canAfford}
        focusable={false}
        message={i18n.text("ui.purchasable-shop-tile.2", "Not Enough Gold")}
      >
        {renderMedia({
          canPurchase,
          label: i18n.displayText(i18n.read(() => getShopItemAriaLabel(title, price, purchased, canAfford))),
          chip: <ShopPriceChip price={price} purchased={purchased} canAfford={canAfford} />,
        })}
      </DisabledTooltip>
    </div>
  );
}

/** Answers on the item once its purchase is accepted; a refused purchase leaves it still. */
function usePurchaseMotion(purchased: boolean, collect: (source: Element | null) => void) {
  const frameRef = useRef<HTMLDivElement>(null);
  const wasPurchased = useRef(purchased);
  const collectRef = useLatestRef(collect);
  useLayoutEffect(() => {
    if (purchased && !wasPurchased.current) collectRef.current(frameRef.current);
    wasPurchased.current = purchased;
  }, [purchased, collectRef]);
  return frameRef;
}

/** Paying has its own sound, so a bought item is heard once it lands. */
function playItemLanding() {
  playUISound("itemCollect", { volume: 0.8, delay: (ITEM_HOP.durationMs * ITEM_HOP.landAt) / 1000 });
}

export function PurchasableCardItem({
  card,
  price,
  gold,
  purchased,
  onBuy,
  widthClass = getTileWidthClass("collection"),
}: BasePurchasableProps & { card: BattleCard; widthClass?: string }) {
  const frameRef = usePurchaseMotion(purchased, flyCardToDeck);
  return (
    <PurchasableFrame
      frameRef={frameRef}
      title={getCardDisplayTitle(card)}
      price={price}
      gold={gold}
      purchased={purchased}
      renderMedia={({ canPurchase, label, chip }) => (
        <BattleCardButton
          card={card}
          onClick={canPurchase ? onBuy : undefined}
          ariaDisabled={!canPurchase}
          ariaLabel={label}
          shineColor={canPurchase ? getCardInspectionShineColors(card) : undefined}
          className={cn(widthClass, canPurchase ? cardInteractiveGlowClass : "cursor-default grayscale")}
        >
          {chip}
        </BattleCardButton>
      )}
    />
  );
}

export function PurchasableGearItem({
  instance,
  price,
  gold,
  purchased,
  onBuy,
}: BasePurchasableProps & { instance: GearInstance }) {
  const i18n = useGameTranslation();
  const frameRef = usePurchaseMotion(purchased, (source) => {
    hopGear(source, instance);
    playItemLanding();
  });
  return (
    <PurchasableFrame
      frameRef={frameRef}
      title={i18n.displayText(getGearInstanceTitle(instance))}
      price={price}
      gold={gold}
      purchased={purchased}
      renderMedia={({ canPurchase, label, chip }) => (
        <GearTile
          instance={instance}
          interactionKey="shop"
          as="button"
          shine={!purchased}
          ariaDisabled={!canPurchase}
          onClick={canPurchase ? onBuy : undefined}
          ariaLabel={label}
        >
          {chip}
        </GearTile>
      )}
    />
  );
}

export function PurchasableTrinketItem({
  trinket,
  price,
  gold,
  purchased,
  onBuy,
}: BasePurchasableProps & { trinket: TrinketEntry }) {
  const i18n = useGameTranslation();
  const frameRef = usePurchaseMotion(purchased, (source) => {
    hopTrinket(source, getTrinketShineColors(trinket.id));
    playItemLanding();
  });
  return (
    <PurchasableFrame
      frameRef={frameRef}
      title={i18n.displayText(trinket.title)}
      price={price}
      gold={gold}
      purchased={purchased}
      renderMedia={({ canPurchase, label, chip }) => (
        <TrinketTile
          trinket={trinket}
          interactionKey="shop"
          as="button"
          shine={!purchased}
          ariaDisabled={!canPurchase}
          onClick={canPurchase ? onBuy : undefined}
          ariaLabel={label}
        >
          {chip}
        </TrinketTile>
      )}
    />
  );
}
