import { useGameTranslation } from "@/components/use-game-translation";

import { cn } from "@/lib/utils";
import { playUISound } from "@/lib/audio";
import { captureCardPicture, playTransmutation, warmCeremony, type CardPicture } from "@/lib/animation/card-ceremony";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { CircleQuestionMark, MoveRight } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useReducedMotionPreference } from "@/components/ui/use-reduced-motion-preference";
import type { BattleCard } from "@/lib/game-data";
import type { AlchemyVisit, TransmutationSelectionCommand } from "@/lib/active-run-session/alchemy-visits";
import { getTransmutationOffers, canTransmuteCard, isTransmutationSourceCurrent } from "@/lib/alchemist/transmutation";
import { TitledScreenShell } from "../../shared/ui/layout-components";
import { useCaptureEscapeCancel, useHoldEscapeDuringReveal } from "../../shared/ui/dialogs/use-modal-escape-dismiss";
import { SelectableCard } from "../../shared/ui/cards/selectable-card";
import { CardSelectionGrid } from "../../shared/ui/cards/card-selection-grid";
import { CardTitle } from "../../shared/ui/cards/card-description-ui";
import { controlLabelClass, viewCardWidthClass, getCardInspectionShineColors } from "../../shared/config";
import { BattleCardButton } from "../../shared/ui/cards/card-button";
import { getCardDisplayTitle } from "../../shared/ui/cards/card-description-ui";
import { FadeSlot } from "../../shared/ui/use-fade";
import { KeywordTag } from "../../shared/ui/keyword-tag";
import { keywordDefinitions } from "../../shared/config/game-data-catalog";
import { focusableControls, focusControl, isFocusAvailable } from "../../shared/ui/dialogs/focus-navigation";

export function TransmutationScreen({
  runDeck,
  visit,
  onSelect,
  onExchange,
  onContinue,
  afterProgressSaved = (feedback) => feedback(),
  isProgressSavePending = () => false,
}: {
  runDeck: BattleCard[];
  visit: AlchemyVisit;
  onSelect: (selection: TransmutationSelectionCommand) => boolean;
  onExchange: (source: number, offer: number) => BattleCard | null;
  onContinue: () => void;
  afterProgressSaved?: (feedback: () => void) => void;
  isProgressSavePending?: () => boolean;
}) {
  const i18n = useGameTranslation();
  const reducedMotion = useReducedMotionPreference();
  const [keywordGlowRevision, setKeywordGlowRevision] = useState(0);
  const [page, setPage] = useState(0);
  const [error, setError] = useState<"choice" | "alteration" | "">("");
  const [committedHere, setCommittedHere] = useState(false);
  const [resultSaved, setResultSaved] = useState(false);
  const [resultReady, setResultReady] = useState(false);
  const resultAcknowledged = useRef(false);
  const continueButtonRef = useRef<HTMLButtonElement>(null);
  const continued = useRef(false);
  const committingRef = useRef(false);
  const continuationRequest = useRef({ revision: 0 });
  const panelRef = useRef<HTMLDivElement>(null);
  const keyboardInput = useRef(false);
  const restoreFocus = useRef(false);
  const selection = visit.transmutation;
  const choices = selection?.choices;
  const canExchange = useCallback(
    (card: BattleCard, index: number) => !!choices && canTransmuteCard(choices, card, index, runDeck),
    [choices, runDeck],
  );
  const completed = visit.completed;
  const available = useMemo(() => !completed && runDeck.some(canExchange), [completed, runDeck, canExchange]);
  const staleSource = useMemo(
    () => !!visit.transmutation?.source && !visit.completed && !isTransmutationSourceCurrent(visit, runDeck),
    [visit, runDeck],
  );
  const source = staleSource ? null : selection?.source;
  const keyword = source ? selection?.keyword : null;
  const sourceIndex = selection?.sourceIndex ?? undefined;
  const locked = completed || isProgressSavePending();
  const showResult = completed && resultSaved && !!visit.result;
  const eligibleChoices = useMemo(
    () =>
      source && !showResult
        ? choices?.filter((choice) => canTransmuteCard([choice], source, sourceIndex, runDeck))
        : undefined,
    [source, showResult, choices, sourceIndex, runDeck],
  );
  const phase = showResult ? "result" : !source ? "source" : "preview";
  const previewKey = `${selection?.sourceIndex}:${selection?.offerIndex}`;
  const offerIndex = selection?.offerIndex;
  const preview = useMemo(
    () => (source && !showResult && offerIndex != null ? getTransmutationOffers(visit)[offerIndex] : undefined),
    [source, showResult, offerIndex, visit],
  );
  const takeoffRef = useRef<{
    source: CardPicture;
    preview: CardPicture | null;
    colors: readonly string[];
  } | null>(null);
  const [reveal, setReveal] = useState<"running" | "done">();
  const revealing = reveal === "running";
  const resultRef = useRef<HTMLDivElement>(null);
  const previousPhase = useRef(phase);

  useLayoutEffect(() => {
    if (previousPhase.current === phase) return;
    previousPhase.current = phase;
    if (!restoreFocus.current) return;
    restoreFocus.current = false;
    const panel = panelRef.current;
    if (!panel) return;
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && isFocusAvailable(active)) return;
    const controls = phase === "preview" ? panel.querySelector('[role="group"]') : panel;
    focusControl(
      focusableControls(controls ?? panel).find((control) => control.getAttribute("aria-disabled") !== "true"),
    );
  }, [phase]);

  useEffect(() => warmCeremony("transmutation"), []);
  useEffect(() => {
    const requests = continuationRequest.current;
    if (((completed && !visit.result) || (!completed && !available)) && !continued.current) {
      const request = ++requests.revision;
      afterProgressSaved(() => {
        if (request !== requests.revision || continued.current) return;
        continued.current = true;
        onContinue();
      });
    }
    return () => {
      requests.revision++;
    };
  }, [completed, visit.result, available, onContinue, afterProgressSaved]);

  useEffect(() => {
    if (!completed || !visit.result || resultAcknowledged.current) return;
    let active = true;
    afterProgressSaved(() => {
      if (!active || resultAcknowledged.current) return;
      resultAcknowledged.current = true;
      setResultSaved(true);
      // With a reveal, the chime waits for the moment the card changes.
      if (committingRef.current && !takeoffRef.current) playUISound("talentUnlock");
    });
    return () => {
      active = false;
    };
  }, [completed, visit.result, afterProgressSaved]);

  // Runs as soon as the result is laid out; its slot stays hidden beneath the reveal.
  const revealRunning = revealing && showResult;
  useHoldEscapeDuringReveal(revealRunning);
  useLayoutEffect(() => {
    const takeoff = takeoffRef.current;
    if (!revealRunning || !takeoff) return;
    const result = captureCardPicture(resultRef.current);
    if (!result) {
      setReveal("done");
      return;
    }
    playUISound("transmuteGather");
    return playTransmutation({
      ...takeoff,
      result,
      onBurst: () => playUISound("transmuteBurst"),
      onDone: () => setReveal("done"),
    });
  }, [revealRunning]);

  useLayoutEffect(() => {
    if (showResult && resultReady && !revealing) focusControl(continueButtonRef.current);
  }, [showResult, resultReady, revealing]);

  function select(command: TransmutationSelectionCommand) {
    if (locked || isProgressSavePending() || committingRef.current || continued.current) return;
    restoreFocus.current = keyboardInput.current && panelRef.current?.contains(document.activeElement) === true;
    if (onSelect(command)) {
      if (command.kind === "keyword") {
        if (command.keyword !== keyword) setKeywordGlowRevision((revision) => revision + 1);
      } else setKeywordGlowRevision(0);
      playUISound("transmuteSelect");
      setError("");
    } else {
      restoreFocus.current = false;
      setError("choice");
    }
  }

  const back = () => select({ kind: "back" });
  useCaptureEscapeCancel(source && !showResult ? back : undefined);

  function confirm() {
    if (
      locked ||
      isProgressSavePending() ||
      committingRef.current ||
      continued.current ||
      staleSource ||
      selection?.sourceIndex === null ||
      selection?.sourceIndex === undefined ||
      selection.offerIndex === null ||
      !preview
    )
      return;
    committingRef.current = true;
    const originalPicture = captureCardPicture(panelRef.current?.querySelector("[data-transmute-source]"));
    if (originalPicture && !shouldReduceMotion()) {
      takeoffRef.current = {
        source: originalPicture,
        preview: captureCardPicture(panelRef.current?.querySelector("[data-transmute-preview]")),
        colors: keyword ? keywordDefinitions[keyword].shineColors : getCardInspectionShineColors(preview),
      };
      setReveal("running");
    }
    if (onExchange(selection.sourceIndex, selection.offerIndex)) {
      setCommittedHere(true);
    } else {
      committingRef.current = false;
      takeoffRef.current = null;
      setReveal(undefined);
      setError("alteration");
    }
  }

  function leave() {
    if (locked || isProgressSavePending() || committingRef.current || continued.current) return;
    continued.current = true;
    onContinue();
  }

  if (!available && !completed) return null;
  const resultCard = visit.result;

  return (
    <TitledScreenShell title={i18n.text("ui.transmutation-screen.1", "Transmutation")}>
      <div
        ref={panelRef}
        className="mt-5 flex flex-col items-center gap-5 text-center"
        onKeyDownCapture={() => {
          keyboardInput.current = true;
        }}
        onPointerDownCapture={() => {
          keyboardInput.current = false;
          restoreFocus.current = false;
        }}
      >
        {showResult && resultCard ? (
          <>
            <FadeSlot
              swapKey="result"
              className="flex flex-col items-center gap-3"
              onReady={() => setResultReady(true)}
              aria-label={i18n.text("ui.transmutation-screen.2", "Transmutation result")}
            >
              <div
                ref={resultRef}
                inert={revealing}
                data-ceremony={revealing ? "running" : undefined}
                className={cn(
                  "relative",
                  // Its fade would dim the card as the reveal hands over.
                  !reveal && "reward-choice",
                  resultReady && committedHere && !reveal && "reward-choice-selected",
                )}
              >
                <BattleCardButton
                  card={resultCard}
                  comparisonCard={visit.original ?? undefined}
                  ariaLabel={i18n.text("ui.transmutation-screen.3", "Transmuted: {{value0}}", {
                    value0: i18n.read(() => getCardDisplayTitle(resultCard)),
                  })}
                  className={viewCardWidthClass}
                  shineColor={getCardInspectionShineColors(resultCard)}
                  selected
                />
              </div>
              <div data-ceremony={reveal} className={controlLabelClass}>
                <CardTitle card={resultCard} />
              </div>
            </FadeSlot>
            <Button
              ref={continueButtonRef}
              size="lg"
              data-ceremony={reveal}
              className="min-w-56"
              disabled={!resultReady || revealing || isProgressSavePending()}
              onClick={() => {
                if (!resultReady || isProgressSavePending() || continued.current) return;
                continued.current = true;
                onContinue();
              }}
            >
              {i18n.text("ui.transmutation-screen.4", "Continue")}
            </Button>
          </>
        ) : !source ? (
          <>
            <CardSelectionGrid
              items={runDeck.map((card, index) => ({ card, index }))}
              page={page}
              onPageChange={setPage}
              selectedIndex={-1}
              renderItem={({ card, index }) => (
                <SelectableCard
                  card={card}
                  isSelected={false}
                  disabled={locked || !canExchange(card, index)}
                  onSelect={() => select({ kind: "source", index, card })}
                />
              )}
            />
            <Button size="lg" variant="outline" className="min-w-56" disabled={locked} onClick={leave}>
              {i18n.text("ui.transmutation-screen.5", "Leave")}
            </Button>
          </>
        ) : (
          <>
            <div
              className="grid grid-cols-[1fr_auto_1fr] items-start justify-items-center gap-x-8 gap-y-3"
              aria-label={i18n.text("ui.transmutation-screen.7", "Transmutation comparison")}
            >
              <div data-transmute-source className="col-start-1 row-start-1 flex">
                <BattleCardButton
                  card={source}
                  ariaLabel={i18n.text("ui.transmutation-screen.8", "Original: {{value0}}", {
                    value0: i18n.read(() => getCardDisplayTitle(source)),
                  })}
                  className={viewCardWidthClass}
                  wrapperClassName="flex"
                  shineColor={getCardInspectionShineColors(source)}
                />
              </div>
              <div className={cn(controlLabelClass, viewCardWidthClass, "col-start-1 row-start-2")}>
                <CardTitle card={source} />
              </div>
              <MoveRight
                key={keywordGlowRevision}
                aria-hidden="true"
                className={cn(
                  "col-start-2 row-start-1 h-10 w-10 self-center",
                  keyword ? keywordDefinitions[keyword].colorClass : "text-gold-pale",
                  keyword && keywordGlowRevision > 0 && !reducedMotion && "transmutation-arrow-glow",
                )}
              />
              {preview ? (
                <>
                  <div data-transmute-preview className="col-start-3 row-start-1 flex">
                    <BattleCardButton
                      card={preview}
                      comparisonCard={source}
                      ariaLabel={i18n.text("ui.transmutation-screen.9", "Preview: {{value0}}", {
                        value0: i18n.read(() => getCardDisplayTitle(preview)),
                      })}
                      className={viewCardWidthClass}
                      wrapperClassName="flex"
                      shineColor={getCardInspectionShineColors(preview)}
                    />
                  </div>
                  <FadeSlot
                    swapKey={previewKey}
                    className={cn(controlLabelClass, viewCardWidthClass, "col-start-3 row-start-2")}
                  >
                    <CardTitle card={preview} />
                  </FadeSlot>
                </>
              ) : (
                <div
                  aria-hidden="true"
                  className={cn(
                    viewCardWidthClass,
                    "col-start-3 row-start-1 flex aspect-[3/4] items-center justify-center rounded-shell-card border border-dashed border-border text-muted-foreground",
                  )}
                >
                  <CircleQuestionMark className="h-10 w-10" />
                </div>
              )}
            </div>
            <div
              className="flex flex-wrap justify-center gap-3"
              role="group"
              aria-label={i18n.text("ui.transmutation-screen.6", "Alterations")}
            >
              {eligibleChoices?.map((choice) => (
                <KeywordTag
                  key={choice.keyword}
                  keywordId={choice.keyword}
                  pill
                  choice
                  iconOnly
                  selected={keyword === choice.keyword}
                  disabled={locked}
                  onSelect={() => select({ kind: "keyword", keyword: choice.keyword })}
                />
              ))}
            </div>
          </>
        )}
        {source && !showResult && (
          <div className="flex flex-wrap justify-center gap-3">
            <Button size="lg" variant="outline" disabled={locked} onClick={back}>
              {i18n.text("ui.transmutation-screen.10", "Back")}
            </Button>
            <Button
              size="lg"
              variant="primary"
              disabled={
                locked ||
                !keyword ||
                !preview ||
                !eligibleChoices?.some((choice) => choice.keyword === preview.transmuted)
              }
              onClick={confirm}
            >
              {i18n.text("ui.transmutation-screen.11", "Transmute")}
            </Button>
          </div>
        )}
        {(error || staleSource) && (
          <p role="alert">
            {i18n.displayText(
              error === "choice"
                ? "This choice is no longer available."
                : error === "alteration"
                  ? "This alteration is no longer available."
                  : "Your deck changed. Choose a card again.",
            )}
          </p>
        )}
      </div>
    </TitledScreenShell>
  );
}
