import { type GameSession } from "@/features/alchemy/shared/stores/session/game-session-types";
import { sessionFeedback } from "@/features/alchemy/shared/stores/session/session-capabilities";
import { corruptRunCard } from "./corruption-commands";
export interface CorruptionFlowDeps {
  leaveVisit: () => void;
}

export function createCorruptionFlowHandlers(deps: CorruptionFlowDeps, gameSession: GameSession) {
  function handleCorruptCard(cardIndex: number) {
    if (corruptRunCard(cardIndex, gameSession)) sessionFeedback(gameSession).playUISound("corrupt");
  }

  return { handleCorruptCard, handleCorruptionExit: deps.leaveVisit };
}
