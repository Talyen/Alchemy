import { useGameTranslation } from "@/components/use-game-translation";

import { memo } from "react";
import type { TrinketEntry } from "@/lib/game-data";
import { cn } from "@/lib/utils";
import {
  getTrinketShineColors,
  getPlasmaColorPairForTrinket,
  trinketArtFillClass,
  trinketArtImageClass,
} from "@/features/alchemy/shared/config";
import { ShineBorder } from "@/components/ui/shine-border";
import { DetailPopup } from "@/features/alchemy/shared/ui/tooltips/card-popup";
import { TrinketItemTitle } from "@/features/alchemy/shared/ui/gear-item-title";
import { Surface } from "@/features/alchemy/shared/ui/surface";
import { getTrinketArtStyle } from "@/features/alchemy/shared/ui/trinket-art-style";
import { GearSlotArt } from "./gear-slot-art";
import { SLOT_ARIA_LABELS } from "./slot-labels";
import { ARMORY_TRINKET_SLOT_TESTID, armorySlotSurfaceClass, useArmorySlotHover } from "./armory-slot-shell";

export const TrinketSlotButton = memo(function TrinketSlotButton({
  trinket,
  selected,
  editable,
  onSelect,
  onUnequip,
  onCombatLockedAttempt,
  isArtHidden = false,
}: {
  trinket: TrinketEntry | undefined;
  selected: boolean;
  editable: boolean;
  onSelect: () => void;
  onUnequip: () => void;
  onCombatLockedAttempt: () => void;
  isArtHidden?: boolean;
}) {
  const i18n = useGameTranslation();
  const { isHovered, shimmerActive, shimmerToken, wrapperRef, showPopup, onMouseEnter, onMouseLeave, onBlur } =
    useArmorySlotHover("trinket");

  const shineColors = trinket ? getTrinketShineColors(trinket.id) : [];
  // Shine borders appear on hover/focus; the active slot keeps its shine as a selection marker.
  const showShine = shineColors.length > 0 && (isHovered || selected);

  return (
    <div
      ref={wrapperRef}
      data-testid={ARMORY_TRINKET_SLOT_TESTID}
      data-slot="trinket"
      className="relative"
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      {trinket && showPopup ? (
        <DetailPopup
          idPrefix={`armory-slot-${trinket.id}`}
          title={i18n.displayText(<TrinketItemTitle trinket={trinket} />)}
          descriptionLines={trinket.descriptionLines}
          visible={isHovered}
          triggerRef={wrapperRef}
          plasmaColorPair={getPlasmaColorPairForTrinket(trinket)}
        />
      ) : null}
      <Surface
        as="button"
        ariaLabel={i18n.displayText(SLOT_ARIA_LABELS.trinket)}
        ariaPressed={selected}
        overlay={showShine ? <ShineBorder shineColor={shineColors} borderWidth={2} className="z-20" /> : null}
        selected={selected}
        shimmerActive={shimmerActive}
        shimmerToken={shimmerToken}
        onFocus={onMouseEnter}
        onBlur={onBlur}
        className={armorySlotSurfaceClass(editable, showShine, selected)}
        onClick={() => {
          if (!editable) {
            if (selected && trinket) {
              onCombatLockedAttempt();
              return;
            }
            onSelect();
            return;
          }
          if (selected && trinket) onUnequip();
          else onSelect();
        }}
      >
        <GearSlotArt definition={undefined} slot="trinket" />

        {trinket?.art ? (
          <img
            src={trinket.art}
            alt=""
            decoding="async"
            style={getTrinketArtStyle(trinket.art)}
            className={cn(
              trinketArtFillClass,
              trinketArtImageClass,
              "pointer-events-none absolute inset-0 z-10",
              isArtHidden && "opacity-0",
            )}
          />
        ) : null}
      </Surface>
    </div>
  );
});
