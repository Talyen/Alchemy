export { preloadAllSounds, preloadBattleSounds } from "./preload";
export { getSoundUrl } from "./url";
export type { UISound } from "./sound-registry";
export type { PlaySoundOptions } from "./sfx-player";
export { isNonPlayerAudioHost, isAppInBackground } from "./host";
export {
  readMusicPlayback,
  endBossPreview,
  getBossMusicKey,
  invalidateCacheForKey,
  isMusicPaused,
  resumeMusic,
  playMusic,
  previewBossMusic,
} from "./music";
export {
  playBattleEvent,
  playCardSound,
  playDefeat,
  playCountLanding,
  playCountTick,
  playLevelUp,
  playGoldGain,
  playGoldSpend,
  playSliceDeath,
  playUISound,
  playVictory,
  playRunVictory,
  stopAllSfx,
} from "./sfx";
export { setScreenAmbience, stopScreenAmbience } from "./ambience";
export { initAudioHost, setMasterVolume, setMusicVolume, setMuted, setSfxVolume } from "./volume";
export { resetAudioRuntimeForTests } from "./reset";

export { getMusicLyrics, getLyricFrame, type LyricFrame } from "./lyrics";
