import { useGameTranslation } from "@/components/use-game-translation";

import { keywordDefinitions, type CharacterId } from "@/features/alchemy/shared/config/game-data-catalog";
import { playUISound } from "@/lib/audio";
import {
  gearDefinitions,
  getAstralShineColors,
  getGearInstanceTitle,
  isGearCompatibleWithLoadoutSlot,
  type CraftingCurrencyId,
  type GearInstance,
  type GearLoadout,
  type GearLoadouts,
  type GearSlot,
} from "@/lib/gear";
import { cn } from "@/lib/utils";
import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";
import {
  cardSurfaceClass,
  collectionGridTileWidthClass,
  gearArtAspectClass,
  gearArtFillClass,
} from "../../../shared/config";
import { InteractiveArtTile } from "../../../shared/ui/interactive-art-tile";
import { GearDetailPopup } from "../../../shared/ui/tooltips/gear-detail-popup";
import { CHARACTER_ICONS, CHARACTER_KEYWORDS } from "./armory-character-tabs";
import { getArmoryItemInteraction, performArmoryItemAction, reservedReasonFor } from "./armory-item-state";
import type { CraftingResult } from "./crafting-result";
import { ArmoryPagedGrid } from "./paged-picker-grid";
import { CraftingFlash, ReservedLock } from "./parts/armory-item-chrome";
import { targetingRingClass, untargetableClass } from "./targeting-highlight";

export function ItemPickerGrid({
  reservedGear,
  slot,
  loadout,
  loadouts,
  inventory,
  editable,
  salvageMode,
  activeCurrencyId,
  onEquip,
  craftingResult,
  craftingChanges,
  onSalvage,
  onApplyCurrency,
  onCombatLockedAttempt,
  page,
  totalPages,
  onPageChange,
  fillerCount,
  pageItems,
  noMatches,
  hasItems,
  placeholderIndex,
  hiddenArtworkIds,
}: {
  reservedGear: Record<string, CharacterId>;
  slot: GearSlot;
  loadout: GearLoadout;
  loadouts: GearLoadouts;
  inventory: GearInstance[];
  editable: boolean;
  salvageMode: boolean;
  activeCurrencyId: CraftingCurrencyId | null;
  onEquip: (instance: GearInstance) => void;
  craftingResult: CraftingResult | null;
  craftingChanges: Record<string, Record<string, "new" | "modified">>;
  onSalvage: (instance: GearInstance) => void;
  onApplyCurrency: (instance: GearInstance) => void;
  onCombatLockedAttempt: () => void;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  fillerCount: number;
  pageItems: GearInstance[];
  noMatches?: boolean;
  hasItems?: boolean;
  placeholderIndex?: number | null | undefined;
  hiddenArtworkIds?: ReadonlySet<string> | undefined;
}) {
  const i18n = useGameTranslation();
  const reducedMotion = useReducedMotion();
  const equippedBy = useMemo(() => {
    const byInstance = new Map<string, CharacterId>();
    for (const [ownerId, ownerLoadout] of Object.entries(loadouts) as Array<[CharacterId, GearLoadout]>) {
      for (const equippedId of Object.values(ownerLoadout)) {
        if (equippedId) byInstance.set(equippedId, ownerId);
      }
    }
    return byInstance;
  }, [loadouts]);
  const handInventory = useMemo(() => {
    if (slot !== "main-hand" && slot !== "off-hand") return [];
    const mainHandId = loadout["main-hand"];
    const offHandId = loadout["off-hand"];
    if (!mainHandId && !offHandId) return [];
    return inventory.filter((item) => item.instanceId === mainHandId || item.instanceId === offHandId);
  }, [slot, loadout, inventory]);

  return (
    <ArmoryPagedGrid
      noMatches={noMatches}
      hasItems={hasItems}
      page={page}
      totalPages={totalPages}
      onPageChange={onPageChange}
      fillerCount={fillerCount}
      pageItems={pageItems}
      placeholderIndex={placeholderIndex}
      testId="armory-item-picker"
      fillerTestId="armory-inventory-filler"
      renderItem={(item) => {
        const reservedBy = Object.hasOwn(reservedGear, item.instanceId) ? reservedGear[item.instanceId] : undefined;
        const isArtHidden = hiddenArtworkIds?.has(item.instanceId) ?? false;
        const reservationReason = i18n.read(() => reservedReasonFor(reservedBy ?? null));
        const definition = gearDefinitions[item.definitionId];
        const title = getGearInstanceTitle(item);
        const equippedCharacterId = equippedBy.get(item.instanceId) ?? null;
        const EquippedIcon = equippedCharacterId ? CHARACTER_ICONS[equippedCharacterId] : null;
        const keywordId = equippedCharacterId ? CHARACTER_KEYWORDS[equippedCharacterId] : null;
        const colorClass = keywordId ? keywordDefinitions[keywordId]?.colorClass : undefined;
        const loadoutLegal = definition
          ? isGearCompatibleWithLoadoutSlot(definition, slot, loadout, handInventory)
          : false;
        const shineColor = getAstralShineColors(item);
        const target = i18n.read(() =>
          getArmoryItemInteraction({
            instance: item,
            salvageMode,
            activeCurrencyId,
            reservedBy,
            editable,
            surface: { kind: "inventory", loadoutLegal },
          }),
        );
        const { salvageable, blockedReason, mode, targetAriaLabel } = target;
        const disabled = target.incompatible;
        const ariaLabel = targetAriaLabel ?? title;

        return (
          <motion.div
            key={item.instanceId}
            layout={reducedMotion ? false : "position"}
            transition={{ duration: 0.2 }}
            className="relative"
          >
            <div
              data-testid="armory-inventory-item"
              data-gear-title={title}
              data-instance-id={item.instanceId}
              data-salvageable={salvageable ? "true" : undefined}
              className={cn(
                "relative",
                collectionGridTileWidthClass,
                i18n.read(() => targetingRingClass(mode)),
                disabled && "opacity-50",
                target.untargetable && untargetableClass,
              )}
              title={i18n.displayText(
                disabled ? i18n.text("ui.item-picker-grid.d1", "Incompatible with the current loadout") : undefined,
              )}
            >
              <InteractiveArtTile
                id={item.instanceId}
                interactionKey="armory"
                title={i18n.displayText(title)}
                art={definition?.art}
                as="button"
                interactive
                ariaLabel={i18n.displayText(
                  reservationReason
                    ? i18n.text("ui.item-picker-grid.d2", "{{value0}}. {{value1}}", {
                        value0: i18n.displayText(title),
                        value1: i18n.displayText(reservationReason),
                      })
                    : ariaLabel,
                )}
                ariaDisabled={target.ariaDisabled}
                className={cn(cardSurfaceClass, collectionGridTileWidthClass, gearArtAspectClass)}
                imageClassName={cn(gearArtFillClass, isArtHidden && "opacity-0")}
                shineOnHover
                shineColor={shineColor}
                onClick={() =>
                  performArmoryItemAction(target.action, {
                    "combat-locked": onCombatLockedAttempt,
                    salvage: () => onSalvage(item),
                    craft: () => onApplyCurrency(item),
                    incompatible: () => playUISound("error"),
                    equip: () => onEquip(item),
                  })
                }
                popup={({ visible, triggerRef }) => (
                  <GearDetailPopup
                    definition={definition}
                    instance={item}
                    craftingChanges={craftingChanges[item.instanceId]}
                    visible={visible}
                    triggerRef={triggerRef}
                    placement="below"
                    preservePlacementOnResize
                    notice={blockedReason ?? undefined}
                  />
                )}
              >
                {reservedBy && reservationReason ? <ReservedLock /> : null}
                {EquippedIcon ? (
                  <span
                    className={cn(
                      "pointer-events-none absolute top-3 right-3 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/15 bg-black/40 shadow-md backdrop-blur-md",
                      colorClass,
                    )}
                  >
                    <EquippedIcon className="h-7 w-7" />
                  </span>
                ) : null}
              </InteractiveArtTile>
            </div>
            <CraftingFlash result={craftingResult} instanceId={item.instanceId} />
          </motion.div>
        );
      }}
    />
  );
}
