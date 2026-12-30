import type { RunStartSnapshot } from "@/features/alchemy/shared/run-flow/run-start";
import type { ActiveRunData } from "@/lib/active-run-session";
import type { CharacterId } from "@/lib/game-data";
import { gameplayDraftRuntime, type GameplayDraft } from "../../session/gameplay-command";
import { createInitialSessionFields, type RunSessionFields } from "../../session/run-domain-types";
import { createInitialActiveRunFields, type ActiveRunProgressFields } from "../../session/run-state-init";

// ── Run construction / teardown ──────────────────────────────────────────────

export function resetProgress(draft: GameplayDraft): void {
  draft.run.activeRun = {
    ...createInitialActiveRunFields(null, draft.run.activeRun.characterId, gameplayDraftRuntime(draft).generateRunSeed),
    runTalentXP: {},
  };
  draft.run.initialized = false;
}

export function initializeActiveRun(
  draft: GameplayDraft,
  activeRun: ActiveRunData | null,
  fallbackCharacterId: CharacterId = "knight",
): void {
  draft.run.activeRun = createInitialActiveRunFields(
    activeRun,
    fallbackCharacterId,
    gameplayDraftRuntime(draft).generateRunSeed,
  );
  draft.run.initialized = true;
}

export function initializeFromResumeSnapshot(draft: GameplayDraft, activeRun: ActiveRunProgressFields): void {
  draft.run.activeRun = activeRun;
  draft.run.initialized = true;
}

export function applyRunStartSnapshot(draft: GameplayDraft, snapshot: RunStartSnapshot): void {
  draft.run.activeRun = {
    ...createInitialActiveRunFields(null, snapshot.characterId, gameplayDraftRuntime(draft).generateRunSeed),
    ...snapshot,
    runMetaMaxHealth: snapshot.runMaxHealth,
  };
  // The previous run may end without its own teardown (leaving Journey's End
  // through the game menu). Only choices made while setting up this run survive.
  const { pendingCharacterId, pendingContentSystemType, starterDraftChoices } = draft.session;
  Object.assign(draft.session, createInitialSessionFields(), {
    activity: { kind: "idle" },
    pendingCharacterId,
    pendingContentSystemType,
    starterDraftChoices,
  } satisfies Partial<RunSessionFields>);
}
