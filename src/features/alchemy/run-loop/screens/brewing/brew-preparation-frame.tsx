import { useId, type ReactNode, type Ref } from "react";
import { GameMessage } from "@/components/localization";
import { useGameTranslation } from "@/components/use-game-translation";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { GoldCost } from "../../../shared/ui/display-elements";
import { useContinueFocus, type BrewError, type BrewVariant } from "./use-brew-preparation";

interface BrewConfirmAction {
  label: string;
  disabled: boolean;
  buttonRef: Ref<HTMLButtonElement>;
  onClick: () => void;
}

/** Heading, unavailable and error messages, cost and actions around one brewing operation. */
export function BrewPreparationFrame({
  variant,
  heading,
  emptyMessage,
  price,
  affordable,
  submitted,
  error,
  action,
  onBack,
  onContinue,
  children,
}: {
  variant: BrewVariant;
  heading?: string;
  /** Replaces the preparation when no Potion can be used. */
  emptyMessage: string | null;
  price: number;
  affordable: boolean;
  submitted: boolean;
  error: BrewError | null;
  /** Omitted when choosing a Potion confirms it. */
  action?: BrewConfirmAction;
  onBack: () => void;
  onContinue?: (() => void) | undefined;
  children: ReactNode;
}) {
  const i18n = useGameTranslation();
  const priceId = useId();
  const alchemist = variant === "alchemist";
  const showPrice = price > 0 || alchemist;
  const buttonSize = alchemist ? "lg" : "default";
  const buttonClass = alchemist ? "min-w-32" : undefined;
  return (
    <div
      data-potion-preparation
      className={cn("flex w-full flex-col items-center", alchemist ? "gap-6" : "max-w-4xl gap-5")}
    >
      {heading && <h2 className="text-xl">{heading}</h2>}
      {emptyMessage ? <p role="status">{emptyMessage}</p> : children}
      {!submitted && !affordable && (
        <p role="status">
          <GameMessage
            id="ui.brew-potion-panel.s1"
            defaultValue="Not enough Gold. Brewing costs <part0/> Gold."
            parts={{ part0: price }}
          />
        </p>
      )}
      {error && (
        <p role="alert">
          {error === "deck"
            ? i18n.text("ui.brew-potion-panel.error-deck", "Deck changed. Select again.")
            : error === "potion"
              ? i18n.text("ui.brew-potion-panel.error-potion", "This Potion is no longer available.")
              : i18n.text("ui.brew-potion-panel.error-brew", "This brew is no longer available.")}
        </p>
      )}
      <div className="grid">
        <div
          className={cn("col-start-1 row-start-1 flex items-start justify-center gap-3", onContinue && "invisible")}
          inert={Boolean(onContinue)}
          aria-hidden={onContinue ? true : undefined}
        >
          <Button size={buttonSize} variant="outline" className={buttonClass} onClick={onBack}>
            {i18n.text("ui.brew-potion-panel.6", "Back")}
          </Button>
          {action && (
            <div className="flex flex-col items-center gap-3">
              <Button
                size={buttonSize}
                ref={action.buttonRef}
                className={buttonClass}
                aria-describedby={showPrice ? priceId : undefined}
                disabled={action.disabled}
                onClick={action.onClick}
              >
                {action.label}
              </Button>
              {showPrice && (
                <div id={priceId} className="flex h-10 items-center justify-center">
                  <GoldCost amount={price} affordable={affordable} />
                </div>
              )}
            </div>
          )}
        </div>
        {onContinue && (
          <div className="col-start-1 row-start-1 flex items-start justify-center">
            <BrewContinueButton ready onContinue={onContinue} />
          </div>
        )}
      </div>
    </div>
  );
}

export function BrewContinueButton({ ready, onContinue }: { ready: boolean; onContinue?: (() => void) | undefined }) {
  const i18n = useGameTranslation();
  const continueRef = useContinueFocus(onContinue !== undefined);
  return (
    <Button ref={continueRef} size="lg" className="min-w-56" disabled={!ready} onClick={onContinue}>
      {i18n.text("shop.brewing.continue", "Continue")}
    </Button>
  );
}
