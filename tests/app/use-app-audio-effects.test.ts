import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useAppAudioEffects } from "@/app/use-app-effects";
import {
  invalidateCacheForKey,
  isMusicPaused,
  isNonPlayerAudioHost,
  playMusic,
  preloadAllSounds,
  resumeMusic,
  setMasterVolume,
  setMusicVolume,
  setMuted,
  setSfxVolume,
} from "@/lib/audio";
import { MUSIC_KEYS } from "@/lib/game-constants";
import type { Screen } from "@/lib/routing";
import { isDesktop } from "@/lib/platform";
import { useSettingsStore } from "@/features/alchemy/shared/stores/react/settings-store";

const battleActive = vi.hoisted(() => ({ value: false, enemyId: "skeleton", enemyType: "normal" }));

vi.mock("@/features/alchemy/shared/stores/session/run-reads", () => ({
  readBattle: () => ({
    hasActiveBattle: battleActive.value,
    battleState: { currentEnemy: { id: battleActive.enemyId, enemyType: battleActive.enemyType } },
  }),
}));

vi.mock("@/features/alchemy/shared/stores/react/use-run-reads", () => ({
  useHasActiveBattle: () => battleActive.value,
}));

vi.mock("@/lib/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/platform")>()),
  isDesktop: vi.fn(() => false),
}));

vi.mock("@/lib/audio", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/audio")>()),
  setMuted: vi.fn(),
  initAudioHost: vi.fn(),
  setMasterVolume: vi.fn(),
  setMusicVolume: vi.fn(),
  setSfxVolume: vi.fn(),
  preloadAllSounds: vi.fn(),
  playMusic: vi.fn(),
  resumeMusic: vi.fn(),
  isMusicPaused: vi.fn(() => false),
  invalidateCacheForKey: vi.fn(),
  isNonPlayerAudioHost: vi.fn(() => false),
}));

describe("useAppAudioEffects mute-in-background", () => {
  let unmountAudio: (() => void) | undefined;

  function renderAudio(muteInBackground = true, screen: Screen = "menu") {
    const rendered = renderHook(() =>
      useAppAudioEffects({
        masterVolume: 50,
        musicVolume: 50,
        sfxVolume: 50,
        muteInBackground,
        screen,
      }),
    );
    unmountAudio = rendered.unmount;
    return rendered;
  }

  beforeEach(() => {
    battleActive.value = false;
    battleActive.enemyId = "skeleton";
    battleActive.enemyType = "normal";
    useSettingsStore.getState().resetToDefaults();
    vi.mocked(setMuted).mockClear();
    vi.mocked(setMasterVolume).mockClear();
    vi.mocked(setMusicVolume).mockClear();
    vi.mocked(setSfxVolume).mockClear();
    vi.mocked(playMusic).mockClear();
    vi.mocked(preloadAllSounds).mockClear();
    vi.mocked(resumeMusic).mockClear();
    vi.mocked(invalidateCacheForKey).mockClear();
    vi.mocked(isMusicPaused).mockReturnValue(false);
    vi.mocked(isNonPlayerAudioHost).mockReturnValue(false);
    vi.mocked(isDesktop).mockReturnValue(false);
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
  });

  afterEach(() => {
    unmountAudio?.();
    unmountAudio = undefined;
    Object.defineProperty(document, "hidden", { configurable: true, value: false });
  });

  it("starts music with restored volumes before warming effects, without restarting on reveal", () => {
    vi.mocked(isDesktop).mockReturnValue(true);
    const audio = renderHook(
      (initialLoadReady: boolean) =>
        useAppAudioEffects({
          masterVolume: 40,
          musicVolume: 0,
          sfxVolume: 60,
          muteInBackground: true,
          screen: "menu",
          initialLoadReady,
        }),
      { initialProps: false },
    );
    unmountAudio = audio.unmount;
    expect(setMusicVolume).toHaveBeenCalledWith(0);
    expect(setMusicVolume).toHaveBeenCalledBefore(vi.mocked(playMusic));
    expect(playMusic).toHaveBeenCalledExactlyOnceWith(MUSIC_KEYS.MENU);
    expect(preloadAllSounds).not.toHaveBeenCalled();
    audio.rerender(true);
    expect(playMusic).toHaveBeenCalledExactlyOnceWith(MUSIC_KEYS.MENU);
    expect(preloadAllSounds).toHaveBeenCalledOnce();
  });

  it("preloads all sounds only on desktop builds", () => {
    const web = renderAudio(true);
    expect(preloadAllSounds).not.toHaveBeenCalled();
    web.unmount();

    vi.mocked(isDesktop).mockReturnValue(true);
    renderAudio(true);
    expect(preloadAllSounds).toHaveBeenCalledTimes(1);
  });

  it("mutes on blur while the page is still visible", () => {
    renderAudio(true);
    vi.mocked(setMuted).mockClear();

    act(() => {
      window.dispatchEvent(new Event("blur"));
    });

    expect(setMuted).toHaveBeenCalledWith(true);
  });

  it("unmutes on focus when the page is visible", () => {
    renderAudio(true);

    act(() => {
      window.dispatchEvent(new Event("blur"));
    });
    vi.mocked(setMuted).mockClear();

    act(() => {
      window.dispatchEvent(new Event("focus"));
    });

    expect(setMuted).toHaveBeenCalledWith(false);
  });

  it("does not mute on blur when the option is off", () => {
    renderAudio(false);
    vi.mocked(setMuted).mockClear();

    act(() => {
      window.dispatchEvent(new Event("blur"));
    });

    expect(setMuted).toHaveBeenCalledWith(false);
  });

  it("does not unmute on a pointer gesture while the document is hidden", () => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    renderAudio(true);
    vi.mocked(setMuted).mockClear();

    act(() => {
      window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });

    expect(setMuted).not.toHaveBeenCalledWith(false);
  });

  it("unmutes on a pointer gesture while the page is focused and visible", () => {
    const hasFocus = vi.spyOn(Document.prototype, "hasFocus").mockReturnValue(true);
    renderAudio(true);
    vi.mocked(setMuted).mockClear();

    act(() => {
      window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });

    expect(setMuted).toHaveBeenCalledWith(false);
    hasFocus.mockRestore();
  });

  it("force-mutes a non-player host even when mute-in-background is off", () => {
    vi.mocked(isNonPlayerAudioHost).mockReturnValue(true);
    const hasFocus = vi.spyOn(Document.prototype, "hasFocus").mockReturnValue(true);
    renderAudio(false);
    expect(setMuted).toHaveBeenCalledWith(true);
    hasFocus.mockRestore();
  });

  it("stays muted through a click in a non-player host", () => {
    vi.mocked(isNonPlayerAudioHost).mockReturnValue(true);
    const hasFocus = vi.spyOn(Document.prototype, "hasFocus").mockReturnValue(true);
    renderAudio(true);
    vi.mocked(setMuted).mockClear();

    act(() => {
      window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });

    expect(setMuted).not.toHaveBeenCalledWith(false);
    hasFocus.mockRestore();
  });

  it("resumes the current boss track when an undisplayed window becomes audible again", () => {
    battleActive.value = true;
    battleActive.enemyId = "forge-golem";
    battleActive.enemyType = "boss";
    renderAudio(false, "battle");
    // Finish startup recovery, so restoring the window cannot rely on its gesture listeners.
    act(() => window.dispatchEvent(new Event("pointerdown")));
    vi.mocked(playMusic).mockClear();
    vi.mocked(isNonPlayerAudioHost).mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("resize")));
    expect(playMusic).not.toHaveBeenCalled();
    vi.mocked(isMusicPaused).mockReturnValue(true);
    vi.mocked(isNonPlayerAudioHost).mockReturnValue(false);
    act(() => window.dispatchEvent(new Event("focus")));
    expect(setMuted).toHaveBeenLastCalledWith(false);
    expect(resumeMusic).toHaveBeenCalledExactlyOnceWith(MUSIC_KEYS.BOSS_FORGE_GOLEM);
  });

  it("syncs settings percentages as fractional volumes", () => {
    renderAudio(true);
    expect(setMasterVolume).toHaveBeenCalledWith(0.5);
    expect(setMusicVolume).toHaveBeenCalledWith(0.5);
    expect(setSfxVolume).toHaveBeenCalledWith(0.5);
  });

  it("plays battle music when the screen changes to battle", () => {
    const rendered = renderHook(
      ({ screen }: { screen: Screen }) =>
        useAppAudioEffects({
          masterVolume: 50,
          musicVolume: 50,
          sfxVolume: 50,
          muteInBackground: true,
          screen,
        }),
      { initialProps: { screen: "menu" as Screen } },
    );
    unmountAudio = rendered.unmount;
    vi.mocked(playMusic).mockClear();

    rendered.rerender({ screen: "battle" });

    expect(playMusic).toHaveBeenCalledWith(MUSIC_KEYS.BATTLE);
  });

  it.each([
    { screen: "menu" as Screen, enemyId: "skeleton", enemyType: "normal", musicKey: MUSIC_KEYS.MENU },
    { screen: "battle" as Screen, enemyId: "forge-golem", enemyType: "boss", musicKey: MUSIC_KEYS.BOSS_FORGE_GOLEM },
  ])(
    "starts $musicKey on initial mount without waiting for another input or navigation",
    ({ screen, enemyId, enemyType, musicKey }) => {
      battleActive.value = screen === "battle";
      battleActive.enemyId = enemyId;
      battleActive.enemyType = enemyType;
      renderAudio(false, screen);
      expect(playMusic).toHaveBeenCalledExactlyOnceWith(musicKey);
    },
  );

  it.each([
    { enemyId: "skeleton", enemyType: "normal", musicKey: MUSIC_KEYS.BATTLE },
    { enemyId: "forge-golem", enemyType: "boss", musicKey: MUSIC_KEYS.BOSS_FORGE_GOLEM },
  ])(
    "refreshes $enemyId music without interrupting menu music before the battle screen opens",
    ({ enemyId, enemyType, musicKey }) => {
      const rendered = renderHook(
        ({ screen }: { screen: Screen }) =>
          useAppAudioEffects({
            masterVolume: 50,
            musicVolume: 50,
            sfxVolume: 50,
            muteInBackground: true,
            screen,
          }),
        { initialProps: { screen: "menu" as Screen } },
      );
      unmountAudio = rendered.unmount;
      vi.mocked(invalidateCacheForKey).mockClear();
      battleActive.value = true;
      battleActive.enemyId = enemyId;
      battleActive.enemyType = enemyType;

      rendered.rerender({ screen: "menu" });

      expect(invalidateCacheForKey).toHaveBeenCalledWith(musicKey);
      expect(invalidateCacheForKey).not.toHaveBeenCalledWith(MUSIC_KEYS.MENU);
    },
  );

  it("resumes paused music on a foreground gesture", () => {
    vi.mocked(isMusicPaused).mockReturnValue(true);
    const hasFocus = vi.spyOn(Document.prototype, "hasFocus").mockReturnValue(true);
    renderAudio(true);
    vi.mocked(resumeMusic).mockClear();

    act(() => {
      window.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    });

    expect(resumeMusic).toHaveBeenCalledWith(MUSIC_KEYS.MENU);
    hasFocus.mockRestore();
  });

  it("keeps gesture recovery available until music starts, then stops intercepting later inputs", () => {
    const hasFocus = vi.spyOn(Document.prototype, "hasFocus").mockReturnValue(true);
    vi.mocked(isMusicPaused).mockReturnValue(true);
    renderAudio(true);
    act(() => window.dispatchEvent(new Event("pointerdown")));
    // A blocked first attempt leaves the music paused for the next gesture.
    act(() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" })));
    expect(resumeMusic).toHaveBeenCalledTimes(2);
    vi.mocked(isMusicPaused).mockReturnValue(false);
    act(() => window.dispatchEvent(new Event("pointerdown")));
    vi.mocked(isMusicPaused).mockReturnValue(true);
    act(() => window.dispatchEvent(new Event("pointerdown")));
    expect(resumeMusic).toHaveBeenCalledTimes(2);
    hasFocus.mockRestore();
  });
});
