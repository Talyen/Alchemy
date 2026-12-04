import { readRewardActivity } from "@/lib/active-run-session";
import { selectTransmutation, transmuteCard } from "@/features/alchemy/run-loop/navigation/alchemy-commands";
import { getTransmutationOffers, canTransmuteCard, isTransmutationSourceCurrent } from "@/lib/alchemist/transmutation";
import { PLAYABLE_HAND_OPTIONS } from "@/features/alchemy/run-loop/battle/playable-hand";
import { cardSlotKeyOf, gearSlotKeyOf } from "@/features/alchemy/run-loop/shop/shop-commands-core";
import { type GameSession } from "@/features/alchemy/shared/stores/session/game-session-types";
import {
  readActiveRun,
  readActiveRunScreen,
  readRunProfile,
  readRunSession,
} from "@/features/alchemy/shared/stores/session/run-reads";
import { DESTINATIONS } from "@/lib/routing";
import { getRewardChoiceId } from "@/lib/active-run-session";
import {
  canPlayCard,
  getEffectiveDamageScore,
  getBattleOutcomeForSettlement,
  type BattleSnapshot,
  type CombatTextEvent,
} from "@/lib/battle";
import { canCorruptCard } from "@/lib/corruption";
import { canEnterLabyrinthNode } from "@/lib/content-systems/labyrinth/map-generation";
import { canDescendFromLabyrinthNode } from "@/lib/content-systems/labyrinth/map-state";
import { characters, type BattleCard } from "@/lib/game-data";
import { offerBrewingChoices, type BrewingObservation } from "./brewing-offers";
import { scoreCombatCards } from "./combat-policy";
import { scoreStarterDraftCard } from "./draft-policy";
import { brewCandidates } from "./brewing-policy";
import { scoreArchetypeRemoval, scoreStrategyCard } from "./archetype-policy";
import type { OfferChoice } from "./choice-catalog";
import type { createPlaythroughController } from "./controller";
import type { CareerConfig, PlayerChoice } from "./types";

interface RunOfferContext {
  config: CareerConfig;
  controller: ReturnType<typeof createPlaythroughController>;
  offer: OfferChoice;
  choices: PlayerChoice[];
  defenseOnlyTurns?: number;
  recordBrewing?: (observation: BrewingObservation) => void;
  recordBattle: (state: BattleSnapshot, texts: CombatTextEvent[], card?: string) => void;
}

export function offerRunChoices(
  { config, controller, offer, choices, recordBattle, recordBrewing, defenseOnlyTurns }: RunOfferContext,
  gameSession: GameSession,
): void {
  const { flow, shop, labyrinth, nodes, battle } = controller;
  const run = readActiveRun(gameSession);
  const session = readRunSession(gameSession);
  const profile = readRunProfile(gameSession);
  const screen = readActiveRunScreen(gameSession);
  const affinity = (card: BattleCard) => scoreStrategyCard(config.policy, config.hero, card, run.runDeck);
  if (
    config.mode !== "campaign" &&
    run.roomsEncountered >= config.horizon &&
    session.activity.kind !== "battle" &&
    session.activity.kind !== "rewards"
  ) {
    offer("horizon", "end-run", 1, flow.handleAbandonRun);
    return;
  }
  const activity = session.activity;
  switch (activity.kind) {
    case "battle": {
      const state = battle.read().battleState;
      const outcome = getBattleOutcomeForSettlement(state);
      if (outcome === "defeat") offer("settle", "defeat", 1, flow.handleBattleDefeat);
      else if (outcome === "victory") offer("settle", "victory", 1, flow.handleBattleVictory);
      else if (state.wishOptions?.length)
        state.wishOptions.forEach((card, index) =>
          offer(
            "wish",
            card.id,
            affinity(card) + getEffectiveDamageScore(card, state),
            () => battle.chooseWish(state, card.id, card.uid),
            index,
          ),
        );
      else {
        const playable = state.hand.flatMap((card, index) =>
          canPlayCard(state, card, index, PLAYABLE_HAND_OPTIONS) ? [{ card, index }] : [],
        );
        const scores = scoreCombatCards(
          playable.map(({ card }) => card),
          state,
          config.combatPolicy,
          config.brewing === undefined ? undefined : (defenseOnlyTurns ?? 0),
        );
        playable.forEach(({ card, index }, position) => {
          offer(
            "play",
            card.id,
            scores[position]!,
            () => {
              const result = battle.playCard(state, index, card.id);
              if (result) recordBattle(result.state, result.combatTexts, card.id);
              return result;
            },
            index,
          );
        });
        if (!choices.length || choices.every((choice) => choice.score < 0))
          offer("end-turn", "turn", 0, () => {
            const result = battle.endTurn(state);
            if (!result) return null;
            for (const frame of result.frames) {
              recordBattle(frame.turn.state, frame.turn.combatTexts);
              if (frame.companion) recordBattle(frame.companion.state, frame.companion.texts);
            }
            return result;
          });
      }
      break;
    }
    case "rewards": {
      const reward = readRewardActivity(session.activity).state;
      reward.choices.forEach((choice, index) =>
        offer(
          "reward",
          getRewardChoiceId(choice),
          reward.rewardType === "card" ? affinity(choice as BattleCard) + 1 : 1,
          () => flow.claimRewardChoice(getRewardChoiceId(choice)),
          index,
        ),
      );
      if (!reward.choices.length || reward.rewardType === "card")
        offer(
          "skip-reward",
          "skip",
          config.policy === "minimalist" && run.runDeck.length >= 10 ? 100 : -1,
          flow.skipRewards,
        );
      break;
    }
    case "destination":
      readRewardActivity(session.activity).state.destinations.forEach((destination) =>
        offer(
          "destination",
          destination,
          destination === "Campfire" && run.runPlayerHealth < run.runMaxHealth * 0.6
            ? 10
            : config.brewing === "on" &&
                destination === DESTINATIONS.ALCHEMIST_SHOP &&
                profile.gold >= shop().alchemist.getMixPrice() &&
                brewCandidates(run.runDeck).some((c) => c.improvement > 0)
              ? 3
              : 1,
          () => flow.handleDestinationChoice(destination),
        ),
      );
      break;
    case "campfire":
      if (config.brewing !== undefined) {
        const observation = offerBrewingChoices(config, controller, offer, gameSession);
        if (observation) recordBrewing?.(observation);
        break;
      }
      offer("campfire", "rest", 1, flow.handleCampfireContinue);
      break;
    case "transmutation": {
      if (activity.kind !== "transmutation") break;
      const visit = activity.data;
      const selection = visit.transmutation;
      const canExchange = (card: BattleCard, index: number) =>
        canTransmuteCard(selection?.choices ?? [], card, index, run.runDeck);
      if (visit.completed || !run.runDeck.some(canExchange)) {
        offer("transmutation-exit", "continue", 1, () => flow.advanceToNextDestination(activity.kind));
      } else if (!selection || selection.sourceIndex === null || !isTransmutationSourceCurrent(visit, run.runDeck)) {
        run.runDeck.forEach((card, index) => {
          if (canExchange(card, index))
            offer(
              "transmutation-source",
              card.id,
              1,
              () => selectTransmutation({ kind: "source", index, card }, gameSession),
              index,
            );
        });
      } else {
        const { sourceIndex } = selection;
        getTransmutationOffers(visit).forEach((card, index) => {
          if (
            !canTransmuteCard(
              selection.choices.filter((choice) => choice.keyword === card.transmuted),
              selection.source!,
              sourceIndex,
              run.runDeck,
            )
          )
            return;
          offer(
            "transmutation-confirm",
            card.transmuted!,
            affinity(card),
            () => {
              if (!selectTransmutation({ kind: "keyword", keyword: card.transmuted! }, gameSession)) return null;
              return transmuteCard(sourceIndex, index, gameSession);
            },
            index,
          );
        });
      }
      break;
    }
    case "mystery": {
      const visit = activity.data;
      if (visit.mysteryCardChoices?.length)
        visit.mysteryCardChoices.forEach((card, index) =>
          offer("mystery-card", card.id, affinity(card), () => flow.handleMysteryChooseCard(card.id), index),
        );
      else if (visit.mysteryChosenChoice)
        offer("mystery-continue", "continue", 1, () => flow.advanceToNextDestination("mystery"));
      else
        visit.mysteryEvent?.choices.forEach((choice, index) => {
          const label = choice.label.toLowerCase();
          let keywordMatches = 0;
          for (const keyword of characters[config.hero].keywords) if (label.includes(keyword)) keywordMatches++;
          offer("mystery", choice.label, 1 + keywordMatches, () => flow.handleMysteryChoice(choice), index);
        });
      break;
    }
    case "corruption":
      if (!activity.data)
        run.runDeck.forEach((card, index) => {
          if (canCorruptCard(card)) offer("corrupt", card.id, 1, () => flow.handleCorruptCard(index), index);
        });
      offer("corruption-exit", "exit", 0, flow.handleCorruptionExit);
      break;
    case "shop": {
      const actions = shop().merchant;
      activity.data.cards.forEach((card, index) => {
        const key = cardSlotKeyOf(card, index);
        if (!activity.data.purchasedSlotKeys.includes(key) && actions.getCardBuyPrice(card) <= profile.gold)
          offer("buy-card", card.id, affinity(card) + 1, () => actions.buyCard(key), index);
      });
      if (!activity.data.removeUsed && run.runDeck.length > 10 && actions.getRemoveCardPrice() <= profile.gold)
        run.runDeck.forEach((card, index) =>
          offer(
            "remove-card",
            card.id,
            config.policy === "archetype" ? scoreArchetypeRemoval(config.hero, card, run.runDeck) : 2 - affinity(card),
            () => actions.removeCard(index),
            index,
          ),
        );
      offer("shop-continue", "continue", 0, () => flow.advanceToNextDestination(activity.kind));
      break;
    }
    case "alchemist": {
      if (config.brewing !== undefined) {
        const observation = offerBrewingChoices(config, controller, offer, gameSession);
        if (observation) recordBrewing?.(observation);
        break;
      }
      const actions = shop().alchemist;
      activity.data.potions.forEach((card, index) => {
        const key = cardSlotKeyOf(card, index);
        if (!activity.data.purchasedSlotKeys.includes(key) && actions.getPotionBuyPrice(card) <= profile.gold)
          offer("buy-potion", card.id, 1, () => actions.buyPotion(key), index);
      });
      offer("shop-continue", "continue", 0, () => flow.advanceToNextDestination(activity.kind));
      break;
    }
    case "trinket-shop": {
      const actions = shop().trinket;
      activity.data.trinkets.forEach((trinket, index) => {
        const key = cardSlotKeyOf(trinket, index);
        if (!activity.data.purchasedSlotKeys.includes(key) && actions.getBuyPrice(trinket) <= profile.gold)
          offer("buy-trinket", trinket.id, 1, () => actions.buy(key), index);
      });
      offer("shop-continue", "continue", 0, () => flow.advanceToNextDestination(activity.kind));
      break;
    }
    case "equipment-shop": {
      const actions = shop().equipment;
      activity.data.gear.forEach((gear, index) => {
        const key = gearSlotKeyOf(gear);
        if (!activity.data.purchasedSlotKeys.includes(key) && actions.getBuyPrice(gear) <= profile.gold)
          offer("buy-gear", key, 1, () => actions.buy(key), index);
      });
      offer("shop-continue", "continue", 0, () => flow.advanceToNextDestination(activity.kind));
      break;
    }
    case "draft-deck": {
      const wildwood = config.mode === "wildwood";
      const cards = wildwood ? session.wildwoodDraft?.draftChoices : session.starterDraftChoices;
      if (cards?.length)
        cards.forEach((card, index) =>
          offer(
            "draft",
            card.id,
            config.brewing === undefined
              ? affinity(card)
              : scoreStarterDraftCard(config.policy, config.hero, card, run.runDeck),
            () => (wildwood ? flow.handleWildwoodDraftPick(card.id) : flow.handleStarterDraftPick(card.id)),
            index,
          ),
        );
      else
        offer(
          "draft-complete",
          "complete",
          1,
          wildwood ? flow.handleWildwoodDraftComplete : flow.handleStandardDraftComplete,
        );
      break;
    }
    case "difficulty-select":
      offer("difficulty", config.difficulty, 1, () => flow.handleDifficultySelect(config.difficulty));
      break;
    case "wildwood-removal":
      offer("wildwood-removal", "skip", 1, flow.handleWildwoodSkipRemoval);
      break;
    case "labyrinth-map": {
      const map = session.labyrinthMap;
      if (map)
        Object.values(map.nodes).forEach((node) => {
          if (canEnterLabyrinthNode(map, node.id))
            offer("labyrinth-enter", node.id, 1, () => {
              labyrinth.selectNode(node.id);
              return nodes.handleLabyrinthNodeEnter();
            });
          if (canDescendFromLabyrinthNode(map, node.id))
            offer("labyrinth-descend", node.id, 2, () => {
              labyrinth.selectNode(node.id);
              labyrinth.descend();
            });
        });
      break;
    }
    case "idle":
    case "inactive":
      throw new Error(`Unsupported mandatory choice: ${activity.kind} (${screen})`);
  }
  if (!choices.length) throw new Error(`No supported legal choices: ${activity.kind}`);
}
