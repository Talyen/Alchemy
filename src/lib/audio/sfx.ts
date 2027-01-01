import { battleEventSounds, getCardSounds, stingerSounds, uiSounds, type UISound } from "./sound-registry";
import { audioState } from "./state";
import { getSoundUrl } from "./url";
import { createSfxPlayer, type PlaySoundOptions } from "./sfx-player";
import {
  COUNT_TICK,
  SFX_DEFEAT_VOLUME,
  SFX_SLICE_DEATH_VOLUME,
  SFX_UI_VOLUME,
  SFX_VICTORY_VOLUME,
} from "../game-constants";

const player = createSfxPlayer({
  createElement: (name) => (typeof Audio === "undefined" ? undefined : new Audio(getSoundUrl(name))),
  readSettings: () => audioState,
  now: () => performance.now(),
  schedule: (callback, delayMs) => globalThis.setTimeout(callback, delayMs),
  cancel: (timer) => clearTimeout(timer),
});

export function syncActiveHtmlSfxPlayback() {
  player.syncSettings();
}

export function resetHtmlSfxRuntime() {
  player.reset();
}

export function stopAllSfx() {
  player.stopBattleSounds();
}

export function playCardSound(cardId: string, options?: PlaySoundOptions) {
  const sounds = getCardSounds(cardId);
  const sound = sounds[Math.floor(Math.random() * sounds.length)];
  if (!sound) return;
  player.play(sound, options);
  return sound;
}

export function playGoldGain() {
  playBattleEvent("gainGold");
}

export function playGoldSpend() {
  playUISound("shopBuy");
}

export function playBattleEvent(
  event: keyof typeof battleEventSounds,
  { excludeSound, ...options }: PlaySoundOptions & { excludeSound?: string } = {},
) {
  const sound = battleEventSounds[event];
  if (sound && sound !== excludeSound) player.play(sound, options);
  return sound ?? undefined;
}

export function playSliceDeath() {
  playBattleEvent("sliceDeath", { volume: SFX_SLICE_DEATH_VOLUME, trackForCleanup: false });
}

export function playUISound(event: UISound, { volume = 1, ...options }: PlaySoundOptions = {}) {
  const sound = uiSounds[event];
  if (sound) player.play(sound, { ...options, volume: SFX_UI_VOLUME * volume, trackForCleanup: false });
}

let countStep = 0;
let lastCountTickAt = -Infinity;

/** One tick of a counting amount. A run of ticks climbs to a ceiling, then a pause starts it over. */
export function playCountTick() {
  const now = performance.now();
  if (now - lastCountTickAt < COUNT_TICK.gapMs) return;
  countStep = now - lastCountTickAt > COUNT_TICK.restMs ? 0 : countStep + 1;
  lastCountTickAt = now;
  playUISound("selectionTick", {
    volume: COUNT_TICK.volume,
    rate: Math.min(COUNT_TICK.maxRate, 1 + countStep * COUNT_TICK.rateStep),
    cooldownMs: 0,
  });
}

export function playVictory() {
  player.play(stingerSounds.victory, { volume: SFX_VICTORY_VOLUME, trackForCleanup: false });
}

export function playDefeat() {
  player.play(stingerSounds.defeat, { volume: SFX_DEFEAT_VOLUME, trackForCleanup: false });
}

export function playRunVictory() {
  player.play(stingerSounds.runVictory, { volume: SFX_VICTORY_VOLUME, trackForCleanup: false });
}
