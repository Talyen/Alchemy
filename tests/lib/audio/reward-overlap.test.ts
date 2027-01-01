// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
    vi.useFakeTimers({ toFake: ["performance"] });
    vi.setSystemTime(10_000);
    vi.stubGlobal("Audio", FakeAudio);
  });
  afterEach(async () => {
    (await import("@/lib/audio/sfx")).resetHtmlSfxRuntime();
    playing.clear();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("rings only the newest level-up and hushes the count beneath it", async () => {
    const { playCountLanding, playCountTick, playLevelUp } = await import("@/lib/audio/sfx");
    playLevelUp(1);
    playLevelUp(2);
    playCountTick();
    playCountLanding();
    expect(sounding()).toEqual(["level-up-2"]);
    vi.advanceTimersByTime(1000);
    playCountTick();
    expect(sounding()).toEqual(["level-up-2", "loot-tick"]);
  });
});
