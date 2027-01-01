import {
  bindSessionCapabilities,
  sessionFeedback,
} from "@/features/alchemy/shared/stores/session/session-capabilities";
import type { LabyrinthController } from "@/features/alchemy/run-loop/run/labyrinth-controller";
import { presentRunRoomEntry, type RoomPresentation } from "@/features/alchemy/run-loop/run/run-destination-handlers";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";
import { LABYRINTH_TRAVEL_MOTION } from "@/lib/game-constants";
import type { GameSession } from "@/features/alchemy/shared/stores/session/game-session-types";

interface LabyrinthNodeRoutingDeps extends RoomPresentation {
  labyrinth: Pick<LabyrinthController, "enterSelectedNode">;
}

export function createLabyrinthNodeRouting(input: LabyrinthNodeRoutingDeps, gameSession: GameSession) {
  const deps = bindSessionCapabilities(gameSession, input);
  function handleLabyrinthNodeEnter() {
    const entry = deps.labyrinth.enterSelectedNode();
    if (!entry) return false;
    sessionFeedback(gameSession).clearCardHover();
    // Let the hero reach the room before the map fades.
    presentRunRoomEntry(entry, deps, gameSession, shouldReduceMotion() ? undefined : LABYRINTH_TRAVEL_MOTION.holdMs);
    return true;
  }
  return bindSessionCapabilities(gameSession, { handleLabyrinthNodeEnter });
}
