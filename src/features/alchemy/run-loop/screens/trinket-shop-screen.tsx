import { useGameTranslation } from "@/components/use-game-translation";

import { ShopShelf, type ShopShelfProps } from "./shop-shelf";

export function TrinketShopScreen(props: ShopShelfProps<"trinket">) {
  const i18n = useGameTranslation();
  return (
    <ShopShelf
      {...props}
      kind="trinket"
      title={i18n.text("ui.trinket-shop-screen.1", "Trinket Shop")}
      emptyMessage={i18n.text("ui.trinket-shop-screen.2", "All Trinkets have been collected.")}
    />
  );
}
