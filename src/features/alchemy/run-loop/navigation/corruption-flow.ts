import { type GameSession } from "@/features/alchemy/shared/stores/session/game-session-types";
import { sessionFeedback } from "@/features/alchemy/shared/stores/session/session-capabilities";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { corruptRunCard } from "./corruption-commands";
export interface CorruptionFlowDeps {
  leaveVisit: () => void;
}

export function createCorruptionFlowHandlers(deps: CorruptionFlowDeps, gameSession: GameSession) {
  function handleCorruptCard(cardIndex: number) {
    if (!corruptRunCard(cardIndex, gameSession)) return;
    // Without the reveal, nothing would finish the gathering sound.
    sessionFeedback(gameSession).playUISound(shouldReduceMotion() ? "corruptBurst" : "corrupt");
  }

  return { handleCorruptCard, handleCorruptionExit: deps.leaveVisit };
}
