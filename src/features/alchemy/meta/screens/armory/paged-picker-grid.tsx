import { useGameTranslation } from "@/components/use-game-translation";

import { PackageOpen } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { collectionGridGapXClass, collectionGridTileWidthClass, gearArtAspectClass } from "../../../shared/config";
import { FadeSlot } from "../../../shared/ui/use-fade";
import { PaginationControls } from "../../../shared/ui/navigation";

const ARMORY_PICKER_COLUMNS = 3;

const armoryPickerGridStyle = {
  gridTemplateColumns: `repeat(${ARMORY_PICKER_COLUMNS}, minmax(0, 1fr))`,
  justifyContent: "center",
} satisfies CSSProperties;

// Pagination state is owned by useArmoryOrdering (ARMORY_PAGE_SIZE); the page
// size here must stay ROWS x COLUMNS so filler slots complete the last page.
export function ArmoryPagedGrid<T>({
  testId,
  fillerTestId,
  renderItem,
  page,
  totalPages,
  onPageChange,
  fillerCount,
  pageItems,
  placeholderIndex,
  noMatches,
  hasItems = true,
}: {
  testId: string;
  fillerTestId?: string;
  renderItem: (item: T) => ReactNode;
  page: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  fillerCount: number;
  pageItems: T[];
  noMatches?: boolean | undefined;
  /** False when the slot has nothing to browse, rather than nothing matching the criteria. */
  hasItems?: boolean | undefined;
  placeholderIndex?: number | null | undefined;
}) {
  const i18n = useGameTranslation();
  const hasPlaceholder = placeholderIndex !== null && placeholderIndex !== undefined;
  const effectiveFillerCount = hasPlaceholder ? Math.max(0, fillerCount - 1) : fillerCount;

  const renderedElements: ReactNode[] = [];
  let itemIdx = 0;
  const totalSlots = pageItems.length + (hasPlaceholder ? 1 : 0);
  for (let i = 0; i < totalSlots; i++) {
    if (hasPlaceholder && i === placeholderIndex) {
      renderedElements.push(
        <div
          key={`${testId}-placeholder-${i}`}
          data-testid={`${testId}-placeholder`}
          className={cn(collectionGridTileWidthClass, gearArtAspectClass)}
          aria-hidden="true"
        />,
      );
    } else if (itemIdx < pageItems.length) {
      const currentItem = pageItems[itemIdx];
      if (currentItem !== undefined) {
        renderedElements.push(renderItem(currentItem));
      }
      itemIdx++;
    }
  }

  return (
    <section data-testid={testId} className="flex min-h-0 min-w-0 flex-1 flex-col">
      <div className="relative w-full">
        <FadeSlot swapKey={page} className="relative w-full overflow-visible">
          {noMatches ? (
            <div
              data-testid={`${testId}-empty`}
              role="status"
              className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 px-4 text-center text-muted-foreground"
            >
              <PackageOpen aria-hidden="true" className="h-12 w-12" />
              <p className="text-sm">
                {hasItems
                  ? i18n.text("ui.paged-picker-grid.1", "No items match your search and filters.")
                  : i18n.text("ui.paged-picker-grid.2", "No items for this slot.")}
              </p>
            </div>
          ) : null}
          <div
            style={armoryPickerGridStyle}
            className={cn("grid w-full grid-rows-2", collectionGridGapXClass, "gap-y-6")}
          >
            {i18n.displayText(renderedElements)}
            {Array.from({ length: effectiveFillerCount }, (_, index) => index).map((index) => (
              <div
                key={`${testId}-filler-${index}`}
                data-testid={fillerTestId}
                className={cn(collectionGridTileWidthClass, gearArtAspectClass)}
              />
            ))}
          </div>
        </FadeSlot>
      </div>
      <div className="mt-auto flex justify-center">
        <PaginationControls
          page={page}
          totalPages={totalPages}
          onPageChange={onPageChange}
          size="default"
          reserveSpace
          className="mt-0"
        />
      </div>
    </section>
  );
}
