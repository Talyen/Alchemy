import type { GameSession } from "../session/game-session-types";
import { type GameplayState } from "../session/gameplay-state-reads";
import { PROFILE_SAVE_KEYS } from "../session/profile-store-types";
import { RUN_PROFILE_SAVE_KEYS } from "./run-profile-save-fields";
import { runResumeInputsEqual } from "./run-resume-codec";
import { sessionRuntime } from "../session/session-runtime";
import { SETTINGS_SAVE_KEYS } from "@/lib/validation";

// Both autosave and the progress gate use the resume codec's projection.
// Adding a saved field there also makes it participate in change detection.
export function subscribePersistenceCommits(listener: () => void, gameSession: GameSession): () => void {
  const runtime = sessionRuntime(gameSession);
  let previousGameplay = runtime.gameplay.reads.getState();
  let previousSettings = runtime.settings.getState();
  let previousRestore = runtime.progressCompletion.readRestoreVersion();
  const notify = () => {
    const gameplay = runtime.gameplay.reads.getState();
    const settings = runtime.settings.getState();
    const restored = runtime.progressCompletion.readRestoreVersion();
    const changed =
      previousRestore !== restored ||
      !gameplayPersistedInputsEqual(previousGameplay, gameplay) ||
      !fieldsEqual(previousSettings, settings, SETTINGS_SAVE_KEYS);
    // A restore installs both owners before either notification. Advance both
    // baselines first so their notifications emit one complete save snapshot.
    previousGameplay = gameplay;
    previousSettings = settings;
    previousRestore = restored;
    if (changed) listener();
  };
  const unsubscribeSettings = runtime.settings.subscribe(notify);
  const unsubscribeGameplay = runtime.gameplay.reads.subscribe(notify);
  return runtime.track(() => {
    unsubscribeSettings();
    unsubscribeGameplay();
  });
}

function fieldsEqual<T extends object>(previous: T, next: T, keys: ReadonlyArray<keyof T>): boolean {
  return previous === next || keys.every((key) => Object.is(previous[key], next[key]));
}

const persistedComparisonCache = new WeakMap<GameplayState, WeakMap<GameplayState, boolean>>();

function computeGameplayPersistedInputsEqual(previous: GameplayState, next: GameplayState): boolean {
  if (!fieldsEqual(previous.runProfile, next.runProfile, RUN_PROFILE_SAVE_KEYS)) return false;
  if (!Object.is(previous.gear, next.gear)) return false;
  if (!fieldsEqual(previous.profile, next.profile, PROFILE_SAVE_KEYS)) return false;
  return runResumeInputsEqual(
    { run: previous.run.activeRun, session: previous.session },
    { run: next.run.activeRun, session: next.session },
  );
}

export function gameplayPersistedInputsEqual(previous: GameplayState, next: GameplayState): boolean {
  if (previous === next) return true;
  let byNext = persistedComparisonCache.get(previous);
  const cached = byNext?.get(next);
  if (cached !== undefined) return cached;
  const equal = computeGameplayPersistedInputsEqual(previous, next);
  if (!byNext) {
    byNext = new WeakMap();
    persistedComparisonCache.set(previous, byNext);
  }
  byNext.set(next, equal);
  return equal;
}
