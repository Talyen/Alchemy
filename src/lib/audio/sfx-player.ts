import { SFX_COOLDOWN_MS, SFX_STOP_FADE_MS } from "../game-constants";
import { clamp01 } from "../math";
import { fadeOutAudioElement, releaseAudioElement } from "./element";

export interface PlaySoundOptions {
  volume?: number;
  delay?: number;
  /** Playback speed; pitch follows it. */
  rate?: number;
  cooldownMs?: number;
  trackForCleanup?: boolean;
  /** Only the newest cue waiting on a voice plays. One that has started always rings out. */
  voice?: string;
}

interface SfxSettings {
  muted: boolean;
  sfxVolume: number;
  masterVolume: number;
}

interface SfxPlayerDependencies {
  createElement: (name: string) => SfxElement | undefined;
  readSettings: () => SfxSettings;
  now: () => number;
  schedule: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  cancel: (timer: ReturnType<typeof setTimeout>) => void;
}

type SfxElement = Pick<
  HTMLAudioElement,
  | "volume"
  | "muted"
  | "playbackRate"
  | "preservesPitch"
  | "onended"
  | "onerror"
  | "play"
  | "pause"
  | "removeAttribute"
  | "load"
>;

interface CooldownReservation {
  playedAt: number;
}

type CueState =
  | { phase: "ready" }
  | { phase: "pending"; timer: ReturnType<typeof setTimeout> }
  | { phase: "playing"; element: SfxElement }
  | { phase: "finished" };

interface Cue {
  voice: string | undefined;
  trackForCleanup: boolean;
  volume: number;
  state: CueState;
}

const MAX_AMBIENT_SFX = 32;

/** Owns every cue from scheduling through disposal; semantic sound selection stays in sfx.ts. */
export function createSfxPlayer(deps: SfxPlayerDependencies) {
  const cues = new Set<Cue>();
  const fades = new Set<() => void>();
  const cooldowns = new Map<string, CooldownReservation>();

  function finish(cue: Cue, fade = false): boolean {
    const state = cue.state;
    if (state.phase === "finished") return false;
    cue.state = { phase: "finished" };
    cues.delete(cue);
    if (state.phase === "pending") {
      try {
        deps.cancel(state.timer);
      } catch {
        // Ownership is already revoked; a late callback cannot restart this cue.
        // Continue releasing the other cues even if the scheduler failed.
      }
    }
    if (state.phase === "playing") {
      state.element.onended = null;
      state.element.onerror = null;
      if (fade) {
        const end = fadeOutAudioElement(state.element, SFX_STOP_FADE_MS, deps.schedule, () => fades.delete(end));
        fades.add(end);
      } else releaseAudioElement(state.element);
    }
    return true;
  }

  function syncCue(cue: Cue): void {
    if (cue.state.phase !== "playing") return;
    const settings = deps.readSettings();
    cue.state.element.muted = settings.muted;
    cue.state.element.volume = clamp01(cue.volume * settings.sfxVolume * settings.masterVolume);
  }

  function boundAmbientPlayback(): void {
    let excess = -MAX_AMBIENT_SFX;
    for (const cue of cues) {
      if (!cue.trackForCleanup && cue.state.phase === "playing") excess += 1;
    }
    if (excess <= 0) return;
    for (const cue of cues) {
      if (!cue.trackForCleanup && cue.state.phase === "playing") {
        finish(cue);
        if (--excess === 0) return;
      }
    }
  }

  function play(
    name: string,
    {
      volume = 1,
      delay = 0,
      rate = 1,
      cooldownMs = SFX_COOLDOWN_MS,
      trackForCleanup = true,
      voice,
    }: PlaySoundOptions = {},
  ): void {
    if (deps.readSettings().muted) return;
    const cue: Cue = { voice, volume, trackForCleanup, state: { phase: "ready" } };
    const start = () => {
      // A queued timer must not revive a cancelled cue.
      if (!cues.has(cue)) return;
      const playedAt = deps.now();
      const last = cooldowns.get(name)?.playedAt ?? Number.NEGATIVE_INFINITY;
      if (deps.readSettings().muted || playedAt - last < cooldownMs) {
        finish(cue);
        return;
      }
      let element: SfxElement | undefined;
      try {
        element = deps.createElement(name);
      } catch {
        finish(cue);
        return;
      }
      if (!element) {
        finish(cue);
        return;
      }
      cue.state = { phase: "playing", element };
      // Identity, rather than clock equality, protects a newer play from an
      // older failure, even when two plays occur in the same clock tick.
      const reservation = { playedAt };
      cooldowns.set(name, reservation);
      const fail = () => {
        if (!finish(cue)) return;
        if (cooldowns.get(name) === reservation) cooldowns.delete(name);
      };
      element.onended = () => finish(cue);
      element.onerror = fail;
      try {
        syncCue(cue);
        if (rate !== 1) {
          element.preservesPitch = false;
          element.playbackRate = rate;
        }
        if (!cue.trackForCleanup) {
          // Evict by playback start, including sounds scheduled before newer cues.
          cues.delete(cue);
          cues.add(cue);
          boundAmbientPlayback();
        }
        void Promise.resolve(element.play()).catch(fail);
      } catch {
        fail();
      }
    };
    if (voice !== undefined)
      for (const other of cues) if (other.voice === voice && other.state.phase === "pending") finish(other);
    cues.add(cue);
    if (!(delay > 0)) {
      start();
      return;
    }
    try {
      const timer = deps.schedule(start, delay * 1000);
      // An injected clock may run the cue before returning its timer.
      if (cue.state.phase === "ready") cue.state = { phase: "pending", timer };
      else deps.cancel(timer);
    } catch {
      finish(cue);
    }
  }

  return {
    play,
    syncSettings() {
      for (const cue of cues) syncCue(cue);
    },
    stopBattleSounds() {
      for (const cue of cues) if (cue.trackForCleanup) finish(cue, true);
    },
    reset() {
      for (const cue of cues) finish(cue);
      for (const end of fades) end();
      cooldowns.clear();
    },
  };
}
