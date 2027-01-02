import { SAVE_KEY, SAVE_RECOVERY_KEY } from "@/lib/game-constants";
import { type SaveBackend } from "@/lib/platform-save-backend";

import { IS_DEMO, isEditionRunAvailable } from "@/lib/game-edition";
import { logStorageFailure } from "@/lib/storage-logging";
import { createDefaultSaveData } from "./defaults";
import { prepareDemoProgressImport } from "./demo-progress-import";
import { selectSaveCandidates, type SaveLoadState } from "./save-candidates";
import {
  SaveOperationQueue,
  type SaveStorageEvent,
  type SaveWriteInput,
  type SaveWriteOutcome,
} from "./save-operation-queue";
import type { SaveData, UnstampedSaveData } from "./types";

/** Capture transport methods without freezing the caller's adapter or losing its receiver. */
function captureBackend(backend: SaveBackend): SaveBackend {
  return Object.freeze({
    readCandidates: backend.readCandidates.bind(backend),
    write: backend.write.bind(backend),
    writeSync: backend.writeSync.bind(backend),
    clear: backend.clear.bind(backend),
    ...(backend.readDemoImportSource ? { readDemoImportSource: backend.readDemoImportSource.bind(backend) } : {}),
    ...(backend.completeDemoInitialization
      ? { completeDemoInitialization: backend.completeDemoInitialization.bind(backend) }
      : {}),
  });
}

export class SaveStorage {
  private readonly queue = new SaveOperationQueue();
  private writeKeys: ReadonlyArray<typeof SAVE_KEY | typeof SAVE_RECOVERY_KEY> = [SAVE_KEY, SAVE_RECOVERY_KEY];
  private preferRecovery = false;
  private demoInitialization: Promise<SaveLoadState | null> | null = null;
  private lastSavedAt = 0;
  private backend: SaveBackend;

  constructor(
    backend: SaveBackend,
    private readonly now: () => number = () => Date.now(),
  ) {
    this.backend = captureBackend(backend);
  }

  configureBackend(backend: SaveBackend): void {
    if (!this.queue.isIdle) {
      throw new Error("Cannot configure save storage while an operation is pending");
    }
    this.backend = captureBackend(backend);
    this.demoInitialization = null;
    this.writeKeys = [SAVE_KEY, SAVE_RECOVERY_KEY];
    this.preferRecovery = false;
  }

  setWritesDisabled(disabled: boolean): void {
    this.queue.setWritesDisabled(disabled);
  }

  routeWritesToRecovery(): void {
    // Recovery is a route preference, never permission to replace protected data.
    this.preferRecovery = true;
    this.writeKeys = this.writeKeys.filter((key) => key === SAVE_RECOVERY_KEY);
  }

  subscribeEvents(listener: (event: SaveStorageEvent) => void): () => void {
    return this.queue.subscribeEvents(listener);
  }

  isClearing(): boolean {
    return this.queue.isClearPending;
  }

  waitForPendingWrites(): Promise<void> {
    return this.queue.waitForIdle();
  }

  async resetForTests(): Promise<void> {
    await this.queue.reset();
    this.demoInitialization = null;
    this.writeKeys = [SAVE_KEY, SAVE_RECOVERY_KEY];
    this.preferRecovery = false;
    this.lastSavedAt = 0;
  }

  load(): Promise<SaveLoadState> {
    const resumeWrites = this.queue.prepareWriteResume();
    return this.queue.enqueueLoad(async () => {
      const read = async (key: string) => {
        try {
          return await this.backend.readCandidates(key);
        } catch (error) {
          return { ok: false as const, error };
        }
      };
      const [primary, recovery] = await Promise.all([read(SAVE_KEY), read(SAVE_RECOVERY_KEY)]);
      if (!primary.ok) logStorageFailure("Main save candidates could not be read", primary.error);
      if (!recovery.ok) logStorageFailure("Recovery save candidates could not be read", recovery.error);
      const primaryCandidates = primary.ok ? primary.candidates : [];
      const recoveryCandidates = recovery.ok ? recovery.candidates : [];
      const selection = selectSaveCandidates(primaryCandidates, recoveryCandidates);
      this.writeKeys = selection.writeSlots.map((slot) => (slot === "primary" ? SAVE_KEY : SAVE_RECOVERY_KEY));
      const primaryUnreadable = !primary.ok || primary.localReadFailed === true || primary.cloudReadFailed === true;
      const recoveryUnreadable = !recovery.ok || recovery.localReadFailed === true || recovery.cloudReadFailed === true;
      if (primaryUnreadable) this.writeKeys = this.writeKeys.filter((key) => key === SAVE_RECOVERY_KEY);
      // If both sources are unavailable, recovery remains the last-resort lane.
      // Otherwise preserve unreadable recovery data, including after primary write failure.
      // A readable recovery copy must not leave a healthy primary without a write slot.
      if (recoveryUnreadable && !primaryUnreadable) this.writeKeys = selection.primaryProtected ? [] : [SAVE_KEY];
      if (this.preferRecovery) this.writeKeys = this.writeKeys.filter((key) => key === SAVE_RECOVERY_KEY);
      let loaded = selection.state;

      if (primaryCandidates.length === 0 && recoveryCandidates.length === 0) {
        // Empty candidates establish a new career only when every source was read.
        const readFailed = primaryUnreadable || recoveryUnreadable;
        loaded = { data: createDefaultSaveData(), status: { kind: readFailed ? "unavailable" : "ok" } };
        if (!IS_DEMO && this.writeKeys[0] === SAVE_KEY && !readFailed && this.backend.readDemoImportSource) {
          this.demoInitialization ??= this.initializeDemoProgress();
          loaded = (await this.demoInitialization) ?? loaded;
        }
      }
      if (loaded.data.activeRun && !isEditionRunAvailable(loaded.data.activeRun)) loaded.data.activeRun = null;
      this.lastSavedAt = Math.max(this.lastSavedAt, loaded.data.lastSavedAt);
      resumeWrites();
      return loaded;
    });
  }

  private async initializeDemoProgress(): Promise<SaveLoadState | null> {
    try {
      const source = await this.backend.readDemoImportSource!();
      if (source.readFailed) {
        this.demoInitialization = null;
        return null;
      }
      const snapshot = prepareDemoProgressImport(source);
      if (snapshot) {
        if (this.queue.areWritesDisabled()) {
          this.demoInitialization = null;
          return null;
        }
        // Initialization already owns the operation lane through load().
        // Enqueuing another operation here would wait on this very load.
        const outcome = await this.writeSaveSnapshot(snapshot);
        if (outcome !== "saved") {
          this.demoInitialization = null;
          return null;
        }
        try {
          await this.backend.completeDemoInitialization?.();
        } catch (error) {
          logStorageFailure("Imported progress was saved but its initialization receipt failed", error);
        }
        return { data: { ...snapshot, lastSavedAt: 0 }, status: { kind: "ok" }, importedDemoProgress: true };
      }
      if ((await this.backend.completeDemoInitialization?.()) === false) this.demoInitialization = null;
    } catch (error) {
      this.demoInitialization = null;
      logStorageFailure("Demo progress initialization failed", error);
    }
    return null;
  }

  private trySerializeSaveSnapshot(data: SaveWriteInput, context: "" | " during page exit"): string | null {
    try {
      const snapshot = typeof data === "function" ? data() : data;
      // Slot selection keeps the first candidate on ties. New progress must
      // outrank the loaded save and older writes even if the clock stalls or rewinds.
      const savedAt = Math.max(Math.floor(this.now()), this.lastSavedAt + 1);
      if (!Number.isSafeInteger(savedAt)) throw new Error("Save timestamp exceeds the supported integer range");
      const payload: SaveData = { ...snapshot, lastSavedAt: savedAt };
      const serialized = JSON.stringify(payload);
      this.lastSavedAt = savedAt;
      return serialized;
    } catch (error) {
      logStorageFailure(`Save data could not be serialized${context}`, error);
      return null;
    }
  }

  private async writeSaveSnapshot(data: UnstampedSaveData): Promise<SaveWriteOutcome> {
    if (this.writeKeys.length === 0) return "failed";
    const serialized = this.trySerializeSaveSnapshot(data, "");
    if (serialized === null) return "failed";
    return this.writeSerializedSnapshot(serialized);
  }

  private async tryWriteSnapshot(key: string, serialized: string, failureMessage: string): Promise<boolean> {
    try {
      const result = await this.backend.write(key, serialized);
      if (result.ok) return true;
      logStorageFailure(failureMessage, result.error);
    } catch (error) {
      logStorageFailure(failureMessage, error);
    }
    return false;
  }

  private async writeSerializedSnapshot(serialized: string): Promise<SaveWriteOutcome> {
    for (const key of this.writeKeys) {
      const failure = key === SAVE_KEY ? "Save data could not be written" : "Recovery save could not be written";
      if (await this.tryWriteSnapshot(key, serialized, failure)) {
        if (key === SAVE_RECOVERY_KEY) this.writeKeys = [SAVE_RECOVERY_KEY];
        return "saved";
      }
    }
    return "failed";
  }

  // Keep this synchronous: exit flushing checks queue ownership before yielding.
  private tryWriteExitSnapshot(key: string, serialized: string, failureMessage: string): boolean | null {
    try {
      const result = this.backend.writeSync(key, serialized);
      if (result === null) return null;
      if (result.ok) return true;
      logStorageFailure(failureMessage, result.error);
    } catch (error) {
      logStorageFailure(failureMessage, error);
    }
    return false;
  }

  async save(
    data: SaveWriteInput,
    validate: () => SaveWriteOutcome | undefined = () => undefined,
  ): Promise<SaveWriteOutcome> {
    return await this.queue.enqueue(data, async (snapshot) => validate() ?? this.writeSaveSnapshot(snapshot));
  }

  /**
   * Exit flush: the synchronous write uses one pre-serialized payload; when the
   * queue is busy, a trailing queued write re-serializes the same snapshot so it
   * stamps its own fresh lastSavedAt. The sync write and the idle check below
   * run without an interleaving await, so the check-and-enqueue is atomic on the
   * event loop: the trailing enqueue supersedes queued stale snapshots so an
   * in-flight async write cannot land after the exit snapshot.
   */
  async saveForExit(
    data: SaveWriteInput,
    validate: () => SaveWriteOutcome | undefined = () => undefined,
  ): Promise<SaveWriteOutcome> {
    const invalid = validate();
    if (invalid) return invalid;
    if (this.queue.areWritesDisabled() || this.queue.isClearPending) return "skipped";
    // Slot protection is unknown until every preceding load finishes. The
    // synchronous fast path must not bypass that decision, even during exit.
    if (this.queue.isLoadPending) return this.save(data, validate);
    if (this.writeKeys.length === 0) return "failed";
    const serialized = this.trySerializeSaveSnapshot(data, " during page exit");
    if (serialized === null) return "failed";
    for (const key of this.writeKeys) {
      const failure =
        key === SAVE_KEY
          ? "Save data could not be written during page exit"
          : "Recovery save could not be written during page exit";
      const syncResult = this.tryWriteExitSnapshot(key, serialized, failure);
      if (syncResult === false) continue;
      if (key === SAVE_RECOVERY_KEY) this.writeKeys = [SAVE_RECOVERY_KEY];
      if (syncResult === true && this.queue.isIdle) return "saved";
      return this.save(data, validate);
    }
    return "failed";
  }

  async clear(mode: "default" | "localWipe" = "default"): Promise<boolean> {
    const forceLocalWipe = mode !== "default";
    return this.queue.enqueueClear(
      async () => {
        const result = await this.backend.clear(SAVE_KEY, { forceLocalWipe });
        if (result.ok) {
          this.writeKeys = [SAVE_KEY, SAVE_RECOVERY_KEY];
          this.preferRecovery = false;
          this.demoInitialization = Promise.resolve(null);
        }
        return result;
      },
      { onError: (error) => logStorageFailure("Save data could not be cleared", error) },
    );
  }
}
