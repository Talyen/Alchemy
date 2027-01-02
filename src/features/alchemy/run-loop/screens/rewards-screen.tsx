import { useGameTranslation } from "@/components/use-game-translation";

import { type ReactNode, useMemo, useRef, useState } from "react";
import { useUiStore } from "../../shared/stores/react/ui-store";
import { getCardKeywordView } from "@/lib/game-data";
import { getGearInstanceTitle } from "@/lib/gear";
import { cn } from "@/lib/utils";
import { MATERIAL_IDS, type MaterialId } from "@/lib/homestead/types";

import { GearTile, TrinketTile } from "../../shared/ui/collection-art-tiles";
import { FoundResourcesRow } from "../../shared/ui/found-resources-row";
import { SelectableCard } from "../../shared/ui/cards/selectable-card";
import { Button } from "@/components/ui/button";
import { TitledScreenShell } from "../../shared/ui/layout-components";
import { usePlasmaInteraction } from "../../shared/ui/use-plasma-source";
import { FadeSlot } from "../../shared/ui/use-fade";
import { flyCardToDeck } from "../../shared/ui/fly-card-to-deck";
import { hopGear, hopTrinket } from "../../shared/ui/collect-hop";
import {
  getPlasmaKeywordsForGear,
  getPlasmaColorPair,
  getCardInspectionShineColors,
  getTrinketShineColors,
  sectionTitleClass,
} from "@/features/alchemy/shared/config";
import { getTrinketKeywords } from "@/features/alchemy/shared/config/game-data-catalog";
import {
  getRewardChoiceId,
  resolveRewardChoice,
  type ResolvedRewardChoice,
  type RewardState,
} from "@/lib/active-run-session";

/** Cards leave for the deck; Gear and Trinkets hop where they stand. Returns whether the reward left its place. */
function collectReward(rewardState: RewardState, id: string, source: Element | null): boolean {
  switch (rewardState.rewardType) {
    case "card":
      return flyCardToDeck(source);
    case "gear": {
      const instance = rewardState.choices.find((choice) => getRewardChoiceId(choice) === id);
      if (instance) hopGear(source, instance);
      return false;
    }
    case "boon":
    case "trinket":
      hopTrinket(source, getTrinketShineColors(id));
      return false;
  }
}

function RewardChoiceItems({
  rewardState,
  disabled,
  onClaimReward,
}: {
  rewardState: RewardState;
  disabled: boolean;
  onClaimReward: (id: string) => boolean | void;
}) {
  const i18n = useGameTranslation();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  // Without a flight, as in reduced motion, the claimed card stays lit in its place.
  const [joinsDeck, setJoinsDeck] = useState(false);
  const choiceElements = useRef(new Map<string, HTMLElement>());
  function claim(id: string) {
    if (disabled) return;
    if (onClaimReward(id) === false) return;
    setJoinsDeck(collectReward(rewardState, id, choiceElements.current.get(id) ?? null));
    setSelectedId(id);
  }
  function frame(id: string, child: ReactNode) {
    return (
      <div
        key={id}
        ref={(element) => {
          if (element) choiceElements.current.set(id, element);
          else choiceElements.current.delete(id);
        }}
        className={cn(
          "reward-choice relative flex justify-center",
          selectedId === id && "reward-choice-selected",
          selectedId !== null && selectedId !== id && "reward-choice-dim",
        )}
        data-joins-deck={(selectedId === id && joinsDeck) || undefined}
        data-reward-selected={selectedId === id || undefined}
      >
        {i18n.displayText(child)}
      </div>
    );
  }
  // Each choice cell shares the same flex centering so card, gear, and
  // trinket/boon tiles align identically; tile widths/aspects already match.
  switch (rewardState.rewardType) {
    case "gear":
      return rewardState.choices.map((instance) => {
        const choiceId = getRewardChoiceId(instance);
        return i18n.read(() =>
          frame(
            choiceId,
            <GearTile
              instance={instance}
              interactionKey="reward"
              as="button"
              ariaDisabled={disabled}
              selected={selectedId === choiceId}
              hoverKeywordShine
              onClick={() => claim(choiceId)}
              ariaLabel={i18n.text("ui.rewards-screen.1", "Select {{value0}}", {
                value0: i18n.displayText(getGearInstanceTitle(instance)),
              })}
            />,
          ),
        );
      });
    case "boon":
    case "trinket":
      return rewardState.choices.map((trinket) => {
        const choiceId = getRewardChoiceId(trinket);
        return i18n.read(() =>
          frame(
            choiceId,
            <TrinketTile
              trinket={trinket}
              interactionKey="reward"
              as="button"
              ariaDisabled={disabled}
              selected={selectedId === choiceId}
              temporary={rewardState.rewardType === "boon"}
              onClick={() => claim(choiceId)}
              ariaLabel={i18n.text("ui.rewards-screen.2", "Select {{value0}}", {
                value0: i18n.displayText(trinket.title),
              })}
            />,
          ),
        );
      });
    case "card":
      return rewardState.choices.map((card) => {
        const choiceId = getRewardChoiceId(card);
        return i18n.read(() =>
          frame(
            choiceId,
            <SelectableCard
              card={card}
              isSelected={selectedId === choiceId}
              disabled={disabled}
              shineColor={getCardInspectionShineColors(card)}
              onSelect={() => claim(choiceId)}
              interactionKey="reward"
            />,
          ),
        );
      });
  }
}

function getRewardColorPair(reward: ResolvedRewardChoice | null) {
  if (!reward) return null;
  switch (reward.rewardType) {
    case "gear":
      return getPlasmaColorPair(getPlasmaKeywordsForGear(reward.choice));
    case "boon":
    case "trinket":
      return getPlasmaColorPair(getTrinketKeywords(reward.choice.id));
    case "card":
      return getPlasmaColorPair(getCardKeywordView(reward.choice));
  }
}

function RewardsFound({
  rewardGold,
  rewardMaterials,
  countIn,
}: {
  rewardGold: number;
  rewardMaterials: Partial<Record<MaterialId, number>>;
  countIn: boolean;
}) {
  useGameTranslation();
  const hasRewards = rewardGold > 0 || MATERIAL_IDS.some((mat) => (rewardMaterials[mat] ?? 0) > 0);
  // Reserve one pill-row height in both branches so gold/materials vs none
  // cannot move the choices or Skip footer. Matches ResourcePill md min-h.
  if (!hasRewards) {
    return (
      <div aria-hidden="true" className="flex min-h-[calc(52px*var(--content-scale,1))] items-center justify-center" />
    );
  }
  return (
    <div className="flex min-h-[calc(52px*var(--content-scale,1))] w-full min-w-0 items-center justify-center">
      <FoundResourcesRow gold={rewardGold} materials={rewardMaterials} countIn={countIn} />
    </div>
  );
}

function RewardPlasmaController({ rewardState }: { rewardState: RewardState }) {
  const hoveredCardId = useUiStore((s) => s.hoveredCardId);
  const hoveredReward = useMemo(() => {
    const hoveredId = hoveredCardId?.startsWith("reward-") ? hoveredCardId.slice("reward-".length) : null;
    return hoveredId === null ? null : resolveRewardChoice(rewardState, hoveredId);
  }, [hoveredCardId, rewardState]);
  usePlasmaInteraction(getRewardColorPair(hoveredReward), hoveredReward !== null);
  return null;
}

export function RewardsScreen({
  rewardState,
  onSkip,
  onClaimReward,
  claimInFlight = false,
  rewardMaterials = rewardState.materials,
}: {
  rewardState: RewardState;
  onSkip: () => void;
  onClaimReward: (id: string) => boolean | void;
  claimInFlight?: boolean;
  rewardMaterials?: Partial<Record<MaterialId, number>>;
}) {
  const i18n = useGameTranslation();
  const rewardChoices = rewardState.choices;
  const rewardGold = rewardState.gold;

  const claimLocked = claimInFlight || rewardChoices.length === 0;
  const skipDisabled = claimInFlight;
  const offerKey = `${rewardState.rewardType}:${rewardChoices.map((item) => getRewardChoiceId(item)).join("-")}`;
  // The same loot stays listed through back-to-back rewards; it only counts in once.
  const [firstOfferKey] = useState(offerKey);
  const showSkip = rewardState.rewardType === "card" || rewardChoices.length === 0;

  return (
    <TitledScreenShell title={i18n.text("ui.rewards-screen.3", "Victory")} maxWidthClass="max-w-6xl">
      <RewardPlasmaController rewardState={rewardState} />
      <FadeSlot swapKey={offerKey} className="flex flex-col">
        <h2 className={cn("mt-3 text-center font-sans", sectionTitleClass)}>
          {i18n.text("ui.rewards-screen.4", "Choose a Reward")}
        </h2>
        <div className="mt-4 flex flex-col items-center gap-8">
          {/* Reserve one tile row (collection width 17.2868rem at 3/4 aspect) so
              1-2 choice, empty, and 3-choice states share the same height. */}
          <div className="flex min-h-[calc(23.05*var(--content-rem,1rem))] flex-wrap items-start justify-center gap-6">
            <RewardChoiceItems rewardState={rewardState} disabled={claimLocked} onClaimReward={onClaimReward} />
          </div>
          <RewardsFound
            rewardGold={rewardGold}
            rewardMaterials={rewardMaterials}
            countIn={offerKey === firstOfferKey}
          />
        </div>
        {/* Always reserve Skip footer height; spacer keeps gear/trinket/boon
            aligned with card rewards without adding a second Skip action. */}
        <div className="mt-5 flex min-h-16 justify-center">
          {showSkip ? (
            <Button variant="outline" size="lg" className="min-w-56" disabled={skipDisabled} onClick={onSkip}>
              {i18n.text("ui.rewards-screen.5", "Skip")}
            </Button>
          ) : (
            <div aria-hidden="true" className="h-16" />
          )}
        </div>
      </FadeSlot>
    </TitledScreenShell>
  );
}
