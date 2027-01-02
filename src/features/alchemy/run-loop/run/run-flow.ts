import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { CARD_TO_DECK_MOTION, ITEM_HOP } from "@/lib/game-constants";
import type { BattleStarted } from "@/features/alchemy/shared/stores/commands/battle-start-commands";
import { type GameSession } from "@/features/alchemy/shared/stores/session/game-session-types";
import { clearBattlePresentationUi } from "@/features/alchemy/shared/stores/commands/run-lifecycle";
import {
  bindSessionCapabilities,
  sessionFeedback,
} from "@/features/alchemy/shared/stores/session/session-capabilities";
import type { Screen, ScreenTransitionOptions } from "@/lib/routing";
import { createProgressionCommands } from "./progression-commands";
import { claimRunReward, finishRewardClaim } from "./reward-commands";
import { createDefeatHandlers } from "./run-flow-defeat";
import { createDestinationScreenHandlers } from "./run-flow-destination-screen";
import { createVictoryHandlers } from "./run-flow-victory";

export interface RunFlowShellActions {
  navigateTo: (screen: Screen, prepareNavigation?: () => void, delayMs?: number) => void;
  transition: (screen: Screen, options?: ScreenTransitionOptions) => void;
  presentBattleStart: (result: BattleStarted) => void;
  clearCardHover: () => void;
}

type CompleteRunVictory = (prepareNavigation?: () => void) => void;

export type AdvanceToNextDestination = (expectedActivity: Screen) => void;

export interface RunFlowHandlerDeps {
  actions: RunFlowShellActions;
}

export interface RunOutcomeDeps {
  actions: Pick<RunFlowShellActions, "navigateTo" | "transition" | "clearCardHover">;
}

export function createRunOutcomes(input: RunOutcomeDeps, gameSession: GameSession) {
  const deps = bindSessionCapabilities(gameSession, input);
  const victory = createVictoryHandlers(deps, gameSession);
  const defeat = createDefeatHandlers(deps, gameSession);
  return bindSessionCapabilities(gameSession, {
    victory,
    defeat,
    connect(actions: RunFlowShellActions) {
      return composeRunFlow(
        { actions: bindSessionCapabilities(gameSession, actions) },
        { victory, defeat },
        gameSession,
      );
    },
  });
}

export type RunOutcomes = ReturnType<typeof createRunOutcomes>;

export function createRunFlow(deps: RunFlowHandlerDeps, gameSession: GameSession) {
  return createRunOutcomes(deps, gameSession).connect(deps.actions);
}

function composeRunFlow(
  deps: RunFlowHandlerDeps,
  outcomes: Pick<RunOutcomes, "victory" | "defeat">,
  gameSession: GameSession,
) {
  const { victory, defeat } = outcomes;
  const progression = createProgressionHandlers(deps, gameSession);
  const destination = createDestinationScreenHandlers(deps, progression.advanceToNextDestination, gameSession);
  const rewards = createRewardHandlers(deps, victory.completeRunVictory, gameSession);

  return bindSessionCapabilities(gameSession, {
    handleBattleVictory: victory.handleBattleVictory,
    handleBattleDefeat: defeat.handleBattleDefeat,
    handleAbandonRun: defeat.handleAbandonRun,
    skipRewards: rewards.skipRewards,
    claimRewardChoice: rewards.claimRewardChoice,
    prepareDestinationScreen: progression.prepareDestinationScreen,
    handleDestinationChoice: destination.handleDestinationChoice,
    endLabyrinthRun: defeat.endLabyrinthRun,
    advanceToNextDestination: progression.advanceToNextDestination,
    handleCampfireContinue: destination.handleCampfireContinue,
  });
}

function createProgressionHandlers(deps: RunFlowHandlerDeps, gameSession: GameSession) {
  const commands = createProgressionCommands(gameSession);
  function advanceToNextDestination(expectedActivity: Screen) {
    const nextScreen = commands.leaveVisit(expectedActivity);
    if (!nextScreen) return;
    clearBattlePresentationUi(gameSession);
    deps.actions.navigateTo(nextScreen);
  }
  return {
    prepareDestinationScreen: commands.prepareDestinationScreen,
    advanceToNextDestination,
  };
}

function createRewardHandlers(
  deps: RunFlowHandlerDeps,
  completeRunVictory: CompleteRunVictory,
  gameSession: GameSession,
) {
  function finishRewards(choiceId: string | null): boolean {
    const commit = claimRunReward(choiceId, gameSession);
    if (!commit) return false;
    const releaseClaim = () => finishRewardClaim(gameSession);
    const reward = commit.result.selectedReward;
    if (reward) sessionFeedback(gameSession).playUISound(reward.rewardType === "card" ? "talentUnlock" : "itemCollect");
    deps.actions.clearCardHover();
    if (commit.runEnded) completeRunVictory(releaseClaim);
    else {
      // Let a claimed reward finish moving before the route fades.
      const claimed = shouldReduceMotion() ? null : commit.result.selectedReward;
      const holdMs = claimed?.rewardType === "card" ? CARD_TO_DECK_MOTION.holdMs : ITEM_HOP.holdMs;
      if (claimed) deps.actions.navigateTo(commit.nextScreen, releaseClaim, holdMs);
      else deps.actions.navigateTo(commit.nextScreen, releaseClaim);
      if (commit.battleStarted) deps.actions.presentBattleStart(commit.battleStarted);
    }
    return true;
  }

  return {
    claimRewardChoice: (id: string) => finishRewards(id),
    skipRewards: () => finishRewards(null),
  };
}
