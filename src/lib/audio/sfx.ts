import { battleEventSounds, getCardSounds, stingerSounds, uiSounds, type UISound } from "./sound-registry";
import { audioState } from "./state";
import { getSoundUrl } from "./url";
import { createSfxPlayer, type PlaySoundOptions } from "./sfx-player";
import {
  COUNT_TICK,
  LEVEL_UP_SOUND,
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

const LEVEL_STEP_SOUNDS = ["talentStep1", "talentStep2", "talentStep3"] as const;
const LEVEL_UP_SOUNDS = ["talentLevel1", "talentLevel2", "talentLevel3", "talentLevel4"] as const;
/** When the newest level sounds. In the future while it waits for the one before it. */
let levelSoundAt = -Infinity;
let chordUntil = -Infinity;

/**
 * Levels pass faster than a chord can ring, so each passing level is a short note and the chord waits for the
 * level a bar stops on. They take turns instead of cutting each other off.
 */
export function playLevelUp(levelsGained: number, final: boolean) {
  const now = performance.now();
  if (!final && now < chordUntil) return;
  const sounds = final ? LEVEL_UP_SOUNDS : LEVEL_STEP_SOUNDS;
  const waiting = levelSoundAt > now;
  if (!waiting) levelSoundAt = Math.max(now, levelSoundAt + LEVEL_UP_SOUND.stepGapMs, final ? chordUntil : 0);
  if (final) chordUntil = levelSoundAt + LEVEL_UP_SOUND.chordGapMs;
  playUISound(sounds[Math.min(levelsGained, sounds.length) - 1]!, {
    voice: "level-up",
    delay: (levelSoundAt - now) / 1000,
    cooldownMs: 0,
  });
}

function levelUpRings() {
  return performance.now() - levelSoundAt < COUNT_TICK.levelHushMs;
}

let countStep = 0;
let lastCountTickAt = -Infinity;

/** One coin of a counting amount. A run of them climbs to a ceiling, then a pause starts it over. */
export function playCountTick() {
  const now = performance.now();
  if (now - lastCountTickAt < COUNT_TICK.gapMs || levelUpRings()) return;
  countStep = now - lastCountTickAt > COUNT_TICK.restMs ? 0 : countStep + 1;
  lastCountTickAt = now;
  playUISound("lootTick", {
    volume: COUNT_TICK.volume,
    rate: Math.min(COUNT_TICK.maxRate, 1 + countStep * COUNT_TICK.rateStep),
    cooldownMs: 0,
  });
}

export function playCountLanding() {
  if (!levelUpRings()) playUISound("lootLand", { volume: 0.7 });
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
