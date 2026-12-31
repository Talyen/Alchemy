import { runActivityScreen } from "@/lib/active-run-session";
import type { BattleStartCommands } from "@/features/alchemy/shared/stores/commands/battle-start-commands";
import { type GameSession } from "@/features/alchemy/shared/stores/session/game-session-types";
import { teardownRun } from "@/features/alchemy/shared/stores/commands/run-lifecycle";
import { readRunSession } from "@/features/alchemy/shared/stores/session/run-reads";
import { sessionFeedback } from "@/features/alchemy/shared/stores/session/session-capabilities";
import { canSkipWildwoodRemoval } from "@/lib/content-systems/wildwood/gauntlet";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { CARD_BURN_MOTION } from "@/lib/game-constants";
import { ROUTE_SCREENS, type Screen } from "@/lib/routing";
import { chooseWildwoodDraftCard, completeWildwoodDraft, prepareWildwoodBoss } from "./wildwood-commands";
interface WildwoodGauntletFlowOptions {
  navigateTo: (nextScreen: Screen, prepareNavigation?: () => void, delayMs?: number) => void;
  resumeTo: (nextScreen: Screen) => void;
  presentBattleStart: BattleStartCommands["presentBattleStart"];
  clearCardHover: () => void;
}
export function createWildwoodGauntletFlow(
  { navigateTo, resumeTo, presentBattleStart, clearCardHover }: WildwoodGauntletFlowOptions,
  gameSession: GameSession,
) {
  const startNextWildwoodBoss = (prepareNavigation?: () => void, removeIndex?: number) => {
    const started = prepareWildwoodBoss(removeIndex, gameSession);
    if (!started) {
      prepareNavigation?.();
      return false;
    }
    clearCardHover();
    // A removed card burns away before the picker fades.
    if (removeIndex !== undefined && !shouldReduceMotion())
      navigateTo(ROUTE_SCREENS.BATTLE, prepareNavigation, CARD_BURN_MOTION.holdMs);
    else navigateTo(ROUTE_SCREENS.BATTLE, prepareNavigation);
    presentBattleStart(started.battleStarted);
    return true;
  };
  const resumeWildwoodRun = () => {
    const session = readRunSession(gameSession);
    const screen = runActivityScreen(session.activity);
    if (!session.wildwoodDraft || !screen) {
      teardownRun(gameSession);
      navigateTo(ROUTE_SCREENS.MENU);
      return;
    }
    resumeTo(screen);
  };
  const handleDraftPick = (arg0: Parameters<typeof chooseWildwoodDraftCard>[0]) =>
    chooseWildwoodDraftCard(arg0, gameSession);
  const handleWildwoodDraftComplete = () => {
    if (completeWildwoodDraft(gameSession)) {
      sessionFeedback(gameSession).playUISound("draftComplete");
      startNextWildwoodBoss();
    }
  };
  const handleWildwoodRemoveCard = (index: number) => startNextWildwoodBoss(undefined, index);
  const handleWildwoodSkipRemoval = () => {
    const state = readRunSession(gameSession).wildwoodDraft;
    if (!state || !canSkipWildwoodRemoval(state)) return;
    startNextWildwoodBoss();
  };
  return {
    startNextWildwoodBoss,
    resumeWildwoodRun,
    handleDraftPick,
    handleWildwoodDraftComplete,
    handleWildwoodRemoveCard,
    handleWildwoodSkipRemoval,
  };
}
