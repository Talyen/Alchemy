import { useGameTranslation } from "@/components/use-game-translation";

import { type CSSProperties, type ReactNode, type RefObject, useLayoutEffect, useMemo, useRef, useState } from "react";
import { playUISound } from "@/lib/audio";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { getCardKeywords, type BattleCard } from "@/lib/game-data";
import { DRAFT_FAN_MOTION, DRAFT_ROUNDS } from "@/lib/game-constants";

import { Button } from "@/components/ui/button";
import {
  bodyTextClass,
  collectionTileWidthClass,
  getCardInspectionShineColors,
  getPlasmaColorPair,
} from "@/features/alchemy/shared/config";
import { cn } from "@/lib/utils";
import { BattleCardButton } from "../../shared/ui/cards/card-button";
import { getCardDisplayTitle } from "../../shared/ui/cards/card-description-ui";
import { SelectableCard } from "../../shared/ui/cards/selectable-card";
import { flyArtwork } from "../../shared/ui/fly-artwork";
import { FadeSlot } from "../../shared/ui/use-fade";
import { useLatestRef } from "../../shared/ui/use-latest-ref";
import { TitledScreenShell } from "../../shared/ui/layout-components";
import { usePlasmaInteraction } from "../../shared/ui/use-plasma-source";
import { useInteractiveCard } from "../../shared/ui/use-interactive-card";

// Keep two rows of artwork clear of the heading and Continue at large game sizes.
const DRAFTED_CARD_WIDTH_CLASS = cn(
  collectionTileWidthClass,
  "max-w-[calc((100cqh_-_20*var(--content-rem,1rem))*0.375)]",
);

/** Picks so far, piled where the next one will land. */
function DraftStack({ cards, ref }: { cards: BattleCard[]; ref: RefObject<HTMLDivElement | null> }) {
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-testid="draft-stack"
      className="draft-stack pointer-events-none absolute bottom-[4%] left-1/2 z-10 aspect-[3/4] h-[21%] -translate-x-1/2"
    >
      {cards.map((card, index) => (
        <img
          key={`${card.id}-${String(card.uid ?? index)}`}
          src={card.art}
          alt=""
          draggable={false}
          // Large art decoded late drops out of the stack for a frame on every repaint.
          decoding="sync"
          className="draft-stack-card absolute inset-0 h-full w-full rounded-shell-card border border-border/80 object-cover"
          style={getStackPose(index)}
        />
      ))}
    </div>
  );
}

function getStackPose(index: number): CSSProperties {
  const turn = ((index * 7) % 5) * 3.2 - 6.4;
  return { rotate: `${turn}deg`, translate: `${((index * 3) % 4) - 1.5}px ${index * -2.5}px` };
}

/** Deals the finished deck from the stack into its rows. */
function DraftFan({ stack, onStart, children }: { stack: DOMRect | null; onStart: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const onStartRef = useLatestRef(onStart);
  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid || !stack) return;
    if (shouldReduceMotion()) {
      onStartRef.current();
      return;
    }
    const { startMs, durationMs, staggerMs } = DRAFT_FAN_MOTION;
    const dealt = window.setTimeout(() => {
      playUISound("packOpen");
      onStartRef.current();
    }, startMs);
    const flights = Array.from(grid.children).map((cell, index, cells) => {
      const rect = cell.getBoundingClientRect();
      const stageScale = cell instanceof HTMLElement && cell.offsetWidth > 0 ? rect.width / cell.offsetWidth : 1;
      const x = (stack.left + stack.width / 2 - (rect.left + rect.width / 2)) / stageScale;
      const y = (stack.top + stack.height / 2 - (rect.top + rect.height / 2)) / stageScale;
      const order = cells.length - 1 - index;
      const delay = startMs + order * staggerMs;
      return cell.animate(
        [
          {
            transform: `translate(${x}px, ${y}px) scale(${stack.height / rect.height}) rotate(${(index % 3) * 6 - 6}deg)`,
            ...(order === 0 && { opacity: 0 }),
          },
          { opacity: 1, offset: 0.01 },
          { transform: "none" },
        ],
        {
          duration: durationMs,
          delay,
          easing: "cubic-bezier(0.2, 0.9, 0.25, 1.06)",
          fill: "backwards",
        },
      );
    });
    return () => {
      window.clearTimeout(dealt);
      flights.forEach((flight) => flight.cancel());
    };
  }, [stack, onStartRef]);
  return (
    <div ref={ref} className="mx-auto grid max-w-fit grid-cols-3 justify-items-center gap-6">
      {children}
    </div>
  );
}

function DraftedCardItem({
  card,
  interactionKey,
  onHoverChange,
}: {
  card: BattleCard;
  interactionKey: string;
  onHoverChange: (hovered: boolean) => void;
}) {
  const i18n = useGameTranslation();
  const { isHovered, onHoverStart, onHoverEnd, shimmerActive, shimmerToken } = useInteractiveCard(
    interactionKey,
    card.id,
  );

  return (
    <BattleCardButton
      card={card}
      hovered={isHovered}
      onHoverStart={() => {
        onHoverStart();
        onHoverChange(true);
      }}
      onHoverEnd={() => {
        onHoverEnd();
        onHoverChange(false);
      }}
      ariaLabel={i18n.read(() => getCardDisplayTitle(card))}
      shimmerActive={shimmerActive}
      shimmerToken={shimmerToken}
      scaleOnHover={false}
      shineColor={getCardInspectionShineColors(card)}
      className={DRAFTED_CARD_WIDTH_CLASS}
      wrapperClassName="relative flex justify-center"
    />
  );
}

interface Props {
  onComplete: () => void;
  draftedCards: BattleCard[];
  draftChoices: BattleCard[];
  /** Returns whether the pick was accepted. */
  onPick: (cardId: string) => boolean;
}

export function DraftDeckScreen({ onComplete, draftedCards, draftChoices, onPick }: Props) {
  const i18n = useGameTranslation();
  const round = draftedCards.length;
  const isComplete = draftedCards.length >= DRAFT_ROUNDS;
  const [hoveredCard, setHoveredCard] = useState<BattleCard | null>(null);
  const stackRef = useRef<HTMLDivElement>(null);
  const choiceElements = useRef(new Map<string, HTMLElement>());
  const [stackRect, setStackRect] = useState<DOMRect | null>(null);
  const [fanned, setFanned] = useState(isComplete);
  // Quick picks overlap, so each card in the air stays out of the stack until its own landing.
  const [flights, setFlights] = useState({ inFlight: 0, picked: 0 });
  // A pick takes off before the saved deck grows, so count back from the picks, not the deck.
  const stackedCount = flights.inFlight > 0 ? flights.picked - flights.inFlight : draftedCards.length;
  const dealing = isComplete && stackRect !== null && !fanned;

  function pick(card: BattleCard, key: string) {
    if (!onPick(card.id)) return;
    const stack = stackRef.current;
    const flying = flyArtwork(choiceElements.current.get(key) ?? null, stack, {
      fill: 1,
      turn: ((round * 7) % 5) * 3.2 - 6.4,
      fades: false,
      onLand: () => {
        setFlights((current) => ({ ...current, inFlight: current.inFlight - 1 }));
        playUISound("draftSelect", { volume: 0.8, rate: 0.8 + round * 0.05 });
        stack?.animate([{ scale: "1.1" }, { scale: "1" }], { duration: 180, easing: "ease-out" });
      },
    });
    if (flying && stack) {
      setFlights((current) => ({ inFlight: current.inFlight + 1, picked: round + 1 }));
      setStackRect(stack.getBoundingClientRect());
    }
  }

  const plasmaKeywordIds = useMemo(() => {
    if (!hoveredCard) return null;
    return getCardKeywords(hoveredCard);
  }, [hoveredCard]);
  usePlasmaInteraction(plasmaKeywordIds ? getPlasmaColorPair(plasmaKeywordIds) : null, plasmaKeywordIds !== null);

  return (
    <div className="relative h-full w-full">
      <FadeSlot swapKey={isComplete ? "complete" : round} className="h-full w-full">
        <TitledScreenShell
          title={i18n.displayText(
            isComplete
              ? i18n.text("ui.draft-deck-screen.d1", "Draft Complete")
              : i18n.text("ui.draft-deck-screen.d2", "Draft a Deck"),
          )}
          maxWidthClass="max-w-6xl"
        >
          <p className={cn("mt-3 text-center", bodyTextClass)}>
            {i18n.displayText(
              isComplete
                ? i18n.text("ui.draft-deck-screen.d3", "You drafted {{value0}} cards. Ready to begin your run.", {
                    value0: i18n.displayText(String(draftedCards.length)),
                  })
                : i18n.text("ui.draft-deck-screen.d4", "Pick 1 of 3 cards - {{value0}}/{{value1}} selected", {
                    value0: i18n.displayText(String(round)),
                    value1: i18n.displayText(String(DRAFT_ROUNDS)),
                  }),
            )}
          </p>

          <div className="mx-auto mt-4 w-full">
            {isComplete ? (
              <DraftFan stack={stackRect} onStart={() => setFanned(true)}>
                {draftedCards.map((card, index) => {
                  const itemKey = `drafted-${card.id}-${String(card.uid ?? index)}`;
                  return (
                    <DraftedCardItem
                      key={itemKey}
                      card={card}
                      interactionKey={itemKey}
                      onHoverChange={(hovered) => setHoveredCard(hovered ? card : null)}
                    />
                  );
                })}
              </DraftFan>
            ) : (
              <div className="flex flex-wrap items-start justify-center gap-6">
                {draftChoices.map((card, index) => {
                  const key = `draft-choice-${card.id}-${String(card.uid ?? index)}`;
                  return (
                    <div
                      key={key}
                      ref={(element) => {
                        if (element) choiceElements.current.set(key, element);
                        else choiceElements.current.delete(key);
                      }}
                    >
                      <SelectableCard
                        card={card}
                        isSelected={false}
                        shineColor={getCardInspectionShineColors(card)}
                        onSelect={() => pick(card, key)}
                        interactionKey={`draft-choice-${String(index)}`}
                        onHoverChange={(hovered) => setHoveredCard(hovered ? card : null)}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {isComplete ? (
            <div
              inert={dealing}
              className={cn("mt-6 flex justify-center transition-opacity duration-300", dealing && "opacity-0")}
            >
              <Button size="lg" variant="primary" className="min-w-56" onClick={() => onComplete()}>
                {i18n.text("ui.draft-deck-screen.1", "Continue")}
              </Button>
            </div>
          ) : null}
        </TitledScreenShell>
      </FadeSlot>
      {(!isComplete || dealing) && <DraftStack ref={stackRef} cards={draftedCards.slice(0, stackedCount)} />}
    </div>
  );
}
