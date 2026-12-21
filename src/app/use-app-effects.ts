import { defaultGameSession } from "@/app/application-session";
import { useEffect, useLayoutEffect, useRef } from "react";
import { MUSIC_KEYS } from "@/lib/game-constants";
import {
  getBossMusicKey,
  initAudioHost,
  invalidateCacheForKey,
  isAppInBackground,
  isMusicPaused,
  isNonPlayerAudioHost,
  playMusic,
  resumeMusic,
  preloadAllSounds,
  setMasterVolume,
  setMusicVolume,
  setMuted,
  setSfxVolume,
  setScreenAmbience,
  stopScreenAmbience,
} from "@/lib/audio";
import { logError } from "@/lib/error-logger";
import { isDesktop, setDisplayMode as setPlatformDisplayMode } from "@/lib/platform";
import type { DisplayMode } from "@/features/alchemy/shared/types";
import type { Screen } from "@/lib/routing";
import { readBattle } from "@/features/alchemy/shared/stores/session/run-reads";
import { useHasActiveBattle } from "@/features/alchemy/shared/stores/react/use-run-reads";

interface AppAudioEffectsOptions {
  masterVolume: number;
  musicVolume: number;
  sfxVolume: number;
  muteInBackground: boolean;
  screen: Screen;
  initialLoadReady?: boolean;
}

function pickMusicKey(screen: Screen): string {
  if (screen !== "battle") return MUSIC_KEYS.MENU;
  const battleStore = readBattle(defaultGameSession);
  if (!battleStore.hasActiveBattle) return MUSIC_KEYS.BATTLE;
  const enemy = battleStore.battleState.currentEnemy;
  if (enemy.enemyType !== "boss") return MUSIC_KEYS.BATTLE;
  return getBossMusicKey(enemy.id) ?? MUSIC_KEYS.BATTLE;
}

export function useAppAudioEffects({
  masterVolume,
  musicVolume,
  sfxVolume,
  muteInBackground,
  screen,
  initialLoadReady = true,
}: AppAudioEffectsOptions) {
  const screenRef = useRef(screen);
  const muteInBackgroundRef = useRef(muteInBackground);

  useEffect(() => {
    setMasterVolume(masterVolume / 100);
    setMusicVolume(musicVolume / 100);
    setSfxVolume(sfxVolume / 100);
  }, [masterVolume, musicVolume, sfxVolume]);

  useEffect(() => {
    muteInBackgroundRef.current = muteInBackground;
    setMuted(isNonPlayerAudioHost() || (muteInBackground && isAppInBackground()));
  }, [muteInBackground]);

  useEffect(() => {
    initAudioHost();
    function applyBackgroundMute(event?: Event) {
      const muted = isNonPlayerAudioHost() || (muteInBackgroundRef.current && isAppInBackground(event));
      setMuted(muted);
      // An undisplayed host pauses playback; restoring volume alone cannot resume it.
      if (event && !muted && isMusicPaused()) resumeMusic(pickMusicKey(screenRef.current));
    }

    applyBackgroundMute();
    document.addEventListener("visibilitychange", applyBackgroundMute);
    window.addEventListener("blur", applyBackgroundMute);
    window.addEventListener("focus", applyBackgroundMute);
    window.addEventListener("resize", applyBackgroundMute);
    return () => {
      document.removeEventListener("visibilitychange", applyBackgroundMute);
      window.removeEventListener("blur", applyBackgroundMute);
      window.removeEventListener("focus", applyBackgroundMute);
      window.removeEventListener("resize", applyBackgroundMute);
      setMuted(isNonPlayerAudioHost());
    };
  }, []);

  useEffect(() => {
    if (!initialLoadReady) return;
    setScreenAmbience(screen);
    return stopScreenAmbience;
  }, [initialLoadReady, screen]);

  const hasActiveBattle = useHasActiveBattle();
  const lastBattleActiveRef = useRef(hasActiveBattle);
  useEffect(() => {
    if (hasActiveBattle && !lastBattleActiveRef.current) {
      const musicKey = pickMusicKey("battle");
      invalidateCacheForKey(musicKey);
    }
    lastBattleActiveRef.current = hasActiveBattle;
    // `screen` is intentionally not a dep: the battle-start jingle cares only about
    // the battle-active transition; screen-driven music switches live below.
  }, [hasActiveBattle]);

  useEffect(() => {
    screenRef.current = screen;
    playMusic(pickMusicKey(screen));
  }, [screen]);

  useEffect(() => {
    if (initialLoadReady && isDesktop()) preloadAllSounds();
  }, [initialLoadReady]);

  useEffect(() => {
    function removeGestureListeners() {
      window.removeEventListener("pointerdown", resumeOnGesture, true);
      window.removeEventListener("keydown", resumeOnGesture, true);
    }

    function resumeOnGesture() {
      if (isNonPlayerAudioHost()) return;
      if (muteInBackgroundRef.current && isAppInBackground()) return;
      setMuted(false);
      if (isMusicPaused()) {
        // play() may reject even after an input; preserve the next gesture's
        // retry until the media element actually starts playing.
        resumeMusic(pickMusicKey(screenRef.current));
      } else removeGestureListeners();
    }

    window.addEventListener("pointerdown", resumeOnGesture, { capture: true });
    window.addEventListener("keydown", resumeOnGesture, { capture: true });
    return () => {
      removeGestureListeners();
    };
  }, []);
}

interface AppDisplayEffectsOptions {
  displayMode: DisplayMode;
  brightness: number;
  stageRef: React.RefObject<HTMLElement | null>;
}

export function useAppDisplayEffects({ displayMode, brightness, stageRef }: AppDisplayEffectsOptions) {
  "use no memo";
  useEffect(() => {
    document.body.dataset.displayMode = displayMode;
    if (isDesktop()) void setPlatformDisplayMode(displayMode);
  }, [displayMode]);

  useLayoutEffect(() => {
    const el = stageRef.current;
    if (el) {
      const brightnessFactor = brightness / 100;
      el.style.filter = brightness > 100 ? `brightness(${brightnessFactor})` : "";
    }
  }, [brightness, stageRef]);
}

function stackOf(value: unknown): string | undefined {
  const stack = (value as { stack?: unknown } | null)?.stack;
  return typeof stack === "string" ? stack : undefined;
}

function messageOf(value: unknown): string {
  if (value && typeof value === "object" && "message" in value) {
    const message = (value as { message?: unknown }).message;
    if (typeof message === "string") return message;
  }
  return String(value);
}

export function useGlobalErrorHandlers(): void {
  useEffect(() => {
    function onGlobalError(event: ErrorEvent) {
      logError(
        event.message,
        "global",
        { filename: event.filename, lineno: event.lineno, colno: event.colno },
        stackOf(event.error),
      );
    }

    function onUnhandledRejection(event: PromiseRejectionEvent) {
      const reason: unknown = event.reason;
      logError(messageOf(reason), "promise", undefined, stackOf(reason));
    }

    window.addEventListener("error", onGlobalError);
    window.addEventListener("unhandledrejection", onUnhandledRejection);

    return () => {
      window.removeEventListener("error", onGlobalError);
      window.removeEventListener("unhandledrejection", onUnhandledRejection);
    };
  }, []);
}
