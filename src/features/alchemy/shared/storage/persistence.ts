import { acceptCommand } from "@/features/alchemy/shared/stores/commands/command-outcome";
import { dispatchGameplayCommand } from "@/features/alchemy/shared/stores/session/gameplay-command";
import { gearPersistenceCodec } from "@/features/alchemy/shared/stores/persistence/gear-codec";
import { subscribePersistenceCommits } from "@/features/alchemy/shared/stores/persistence/persistence-commit-filter";
import { profilePersistenceCodec } from "@/features/alchemy/shared/stores/persistence/profile-codec";
import { runProfilePersistenceCodec } from "@/features/alchemy/shared/stores/persistence/run-profile-codec";
import { hydrateGameplayPersistenceFields } from "../stores/persistence/persistence-hydration";
import { isActiveRunActivity } from "@/lib/active-run-session";
import { encodeRunResumeSnapshot } from "../stores/persistence/run-resume-codec";
import { CURRENT_CONTENT_VERSION, CURRENT_GAME_BUILD_VERSION, CURRENT_SAVE_SCHEMA_VERSION } from "@/lib/validation";
import type { GameSession } from "../stores/session/game-session-types";
import { sessionRuntime } from "../stores/session/session-runtime";
import type { AlchemyPersistenceFields, UnstampedSaveData } from "./types";
import { writeSessionSnapshot } from "./io";
import type { SaveWriteInput } from "./save-operation-queue";

export type { AlchemyPersistenceFields } from "./types";

export function encodePersistenceFields(gameSession: GameSession): AlchemyPersistenceFields {
  return {
    ...sessionRuntime(gameSession).settingsCodec.encode(),
    ...profilePersistenceCodec.encode(gameSession),
    ...gearPersistenceCodec.encode(gameSession),
    ...runProfilePersistenceCodec.encode(gameSession),
  };
}

export function hydrateAlchemyPersistenceFields(fields: AlchemyPersistenceFields, gameSession: GameSession): void {
  dispatchGameplayCommand(
    (draft) => {
      hydrateGameplayPersistenceFields(fields, draft);
      return acceptCommand();
    },
    { restore: { settings: fields } },
    gameSession,
  );
}

export function subscribeAlchemyPersistence(listener: () => void, gameSession: GameSession): () => void {
  return subscribePersistenceCommits(listener, gameSession);
}

export function buildAlchemySaveDataFromStores(gameSession: GameSession): UnstampedSaveData {
  return captureSave(gameSession, (save) => save);
}

export function prepareSessionSaveWrite(gameSession: GameSession) {
  // Only the submitter escapes. The payload stays private from capture through a queued or synchronous exit write.
  const input = captureSave(gameSession, (save) => () => save);
  return (mode: "normal" | "exit") => writeSessionSnapshot(input, gameSession, mode);
}

function captureSave<T extends SaveWriteInput>(gameSession: GameSession, format: (save: UnstampedSaveData) => T): T {
  const runtime = sessionRuntime(gameSession);
  const state = runtime.gameplay.reads.getState();
  const token = runtime.progressCompletion.token(state.revision);
  try {
    const activeRun = isActiveRunActivity(state.session.activity)
      ? structuredClone(encodeRunResumeSnapshot({ run: state.run.activeRun, session: state.session }))
      : null;
    // Own every nested value: encodePersistenceFields detaches its slices and
    // activeRun is cloned above, so a save never retains live state or draft views.
    const save: UnstampedSaveData = {
      steamAccountId: null,
      saveSchemaVersion: CURRENT_SAVE_SCHEMA_VERSION,
      gameBuildVersion: CURRENT_GAME_BUILD_VERSION,
      contentVersion: CURRENT_CONTENT_VERSION,
      ...encodePersistenceFields(gameSession),
      activeRun,
    };
    return runtime.saveSnapshots.capture(format(save), state.revision);
  } catch (error) {
    runtime.progressCompletion.complete(token, "failed");
    throw error;
  }
}
