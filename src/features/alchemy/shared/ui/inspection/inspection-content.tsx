import { useGameTranslation } from "@/components/use-game-translation";

import { useId, useMemo, useState, type ReactNode, type RefObject } from "react";
import { X, type LucideIcon } from "lucide-react";
import { ChromeIconButton } from "../chrome-icon-button";
import { type BattleCard } from "../../config/game-data-catalog";
import type { CardDescriptionContext } from "@/lib/game-data";
import { viewCardWidthClass } from "../../config/layout";
import { getCardInspectionShineColors } from "../../config/shine-palettes";
import { BattleCardButton } from "../cards/card-button";
import { getCardDisplayTitle } from "../cards/card-description-ui";
import { CardSelectionGrid } from "../cards/card-selection-grid";
import { sortInspectionCards } from "./card-inspection-sort";
import { useDialogFocus } from "../dialogs/use-dialog-focus";
import { ScreenHeader } from "../layout-components";
import { ModalOverlayShell } from "../dialogs/modal-overlay-shell";

export function InspectionCardGrid({
  cards,
  descriptionContext,
  resetKey,
  sort = true,
}: {
  cards: readonly BattleCard[];
  descriptionContext: CardDescriptionContext;
  resetKey: string;
  sort?: boolean;
}) {
  const i18n = useGameTranslation();
  const [pagination, setPagination] = useState({ key: resetKey, page: 0 });
  if (pagination.key !== resetKey) setPagination({ key: resetKey, page: 0 });
  const items = useMemo(
    () => (sort ? i18n.read(() => sortInspectionCards(cards)) : cards).map((card, index) => ({ card, index })),
    [cards, sort, i18n],
  );
  return (
    <CardSelectionGrid
      items={items}
      page={pagination.key === resetKey ? pagination.page : 0}
      onPageChange={(page) => setPagination({ key: resetKey, page })}
      renderItem={({ card }) => (
        <div className={viewCardWidthClass}>
          <BattleCardButton
            card={card}
            ariaLabel={i18n.read(() => getCardDisplayTitle(card))}
            className={viewCardWidthClass}
            descriptionContext={descriptionContext}
            shineColor={getCardInspectionShineColors(card)}
          />
        </div>
      )}
    />
  );
}

export function InspectionEmptyState({ icon: Icon, label }: { icon: LucideIcon; label: string }) {
  useGameTranslation();
  return (
    <div
      role="img"
      aria-label={label}
      className="flex min-h-40 shrink-0 items-center justify-center text-muted-foreground"
    >
      <Icon aria-hidden="true" className="h-12 w-12" />
    </div>
  );
}

export function InspectionOverlayShell({
  open,
  escapeId,
  testId,
  title,
  header,
  closeLabel,
  onClose,
  returnFocusRef,
  overlayClassName,
  children,
}: {
  open: boolean;
  escapeId: string;
  testId: string;
  title: string;
  header?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null> | undefined;
  overlayClassName?: string;
  children: ReactNode;
}) {
  useGameTranslation();
  return (
    <ModalOverlayShell
      open={open}
      escapeId={escapeId}
      onClose={onClose}
      dismissOnBackdrop
      zIndex={85}
      testId={testId}
      className={overlayClassName ?? "flex items-center justify-center p-6"}
    >
      <InspectionPanel
        header={header}
        title={title}
        closeLabel={closeLabel}
        onClose={onClose}
        returnFocusRef={returnFocusRef}
      >
        {children}
      </InspectionPanel>
    </ModalOverlayShell>
  );
}

function InspectionPanel({
  title,
  header,
  closeLabel,
  onClose,
  returnFocusRef,
  children,
}: {
  title: string;
  header?: ReactNode;
  closeLabel: string;
  onClose: () => void;
  returnFocusRef?: RefObject<HTMLElement | null> | undefined;
  children: ReactNode;
}) {
  useGameTranslation();
  const titleId = useId();
  const { panelRef, handleKeyDown } = useDialogFocus(returnFocusRef);
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Modal contains keyboard focus and stops backdrop clicks
    <div
      ref={panelRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
      onKeyDown={handleKeyDown}
      onClick={(event) => event.stopPropagation()}
      className="alchemy-shell game-page-scroll relative flex max-h-full w-fit max-w-[min(100%,72rem)] flex-col overflow-y-auto rounded-shell-screen border border-border/80 p-6"
    >
      <div className="relative mb-5 flex min-h-11 shrink-0 items-center justify-center px-20">
        {header ? (
          <h2 id={titleId} className="sr-only">
            {title}
          </h2>
        ) : (
          <ScreenHeader as="h2" id={titleId} title={title} />
        )}
        {header}
        <ChromeIconButton
          className="absolute top-0 right-0"
          aria-label={closeLabel}
          data-dialog-initial-focus
          onClick={onClose}
        >
          <X />
        </ChromeIconButton>
      </div>
      {children}
    </div>
  );
}
