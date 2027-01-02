// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { playTransmutation, type CardPicture } from "@/lib/animation/card-ceremony";
import { createEffectStage } from "@/lib/animation/effect-stage";
import { CARD_CEREMONY } from "@/lib/game-constants";

vi.mock("@/lib/animation/animation-prefs", () => ({ shouldReduceMotion: () => false }));
vi.mock("@/lib/animation/effect-stage", () => ({ createEffectStage: vi.fn(), warmEffect: vi.fn() }));

const picture = (): CardPicture => ({ image: new Image(), x: 0, y: 0, width: 100, height: 150, radius: 8 });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  vi.mocked(createEffectStage).mockReturnValue({ draw: vi.fn(), dispose: vi.fn() } as never);
});
afterEach(() => vi.useRealTimers());

it.each([
  ["before", 0],
  ["after", CARD_CEREMONY.transmutation.burstMs + 50],
])("plays the result sound once when skipped %s the burst", (_when, wait) => {
  const calls: string[] = [];
  playTransmutation({
    source: picture(),
    preview: null,
    result: picture(),
    colors: [],
    onBurst: () => calls.push("burst"),
    onDone: () => calls.push("done"),
  });
  vi.advanceTimersByTime(wait);
  window.dispatchEvent(new Event("pointerdown", { cancelable: true }));
  vi.advanceTimersByTime(CARD_CEREMONY.transmutation.endMs);
  expect(calls).toEqual(["burst", "done"]);
});

it("plays on while the confirming key is held, then skips on a fresh press", () => {
  const onDone = vi.fn();
  playTransmutation({
    source: picture(),
    preview: null,
    result: picture(),
    colors: [],
    onBurst: vi.fn(),
    onDone,
  });
  const held = new KeyboardEvent("keydown", { key: "Enter", repeat: true, cancelable: true });
  window.dispatchEvent(held);
  expect(held.defaultPrevented).toBe(true);
  expect(onDone).not.toHaveBeenCalled();
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
  expect(onDone).toHaveBeenCalledOnce();
});
