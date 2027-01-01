// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LEVEL_UP_SOUND } from "@/lib/game-constants";

const playing = new Set<string>();
class FakeAudio {
  volume = 1;
  muted = false;
  playbackRate = 1;
  preservesPitch = true;
  onended = null;
  onerror = null;
  constructor(readonly src: string) {}
  play() {
    playing.add(this.src);
    return Promise.resolve();
  }
  pause() {
    playing.delete(this.src);
  }
  removeAttribute() {}
  load() {}
}
const sounding = () => [...playing].map((src) => /([\w-]+)\.\w+(\?|$)/.exec(src)?.[1]);

describe("reward sounds", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance", "setTimeout", "clearTimeout"] });
    vi.setSystemTime(10_000);
    vi.stubGlobal("Audio", FakeAudio);
  });
  afterEach(async () => {
    (await import("@/lib/audio/sfx")).resetHtmlSfxRuntime();
    playing.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("steps through passing levels, then rings the chord, without cutting either off", async () => {
    const { playCountLanding, playCountTick, playLevelUp } = await import("@/lib/audio/sfx");
    playLevelUp(1, false);
    playLevelUp(2, false);
    playLevelUp(3, true);
    playCountTick();
    playCountLanding();
    expect(sounding()).toEqual(["level-step-1"]);
    vi.advanceTimersByTime(LEVEL_UP_SOUND.stepGapMs);
    expect(sounding()).toEqual(["level-step-1", "level-up-3"]);
    // Another bar's passing levels stay quiet under the chord.
    playLevelUp(1, false);
    vi.advanceTimersByTime(LEVEL_UP_SOUND.stepGapMs);
    expect(sounding()).toEqual(["level-step-1", "level-up-3"]);
    vi.advanceTimersByTime(1000);
    playCountTick();
    expect(sounding()).toEqual(["level-step-1", "level-up-3", "loot-tick"]);
  });
});
