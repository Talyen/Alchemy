export const MUSIC_BASE_PATH = "Music/";
export const SOUNDS_BASE_PATH = "sounds/";

export const MUSIC_KEYS = {
  MENU: "menu",
  BATTLE: "battle",
  BOSS_FORGE_GOLEM: "boss-forge-golem",
  BOSS_FROSTWARDEN: "boss-frostwarden",
  BOSS_BLIGHT_TREANT: "boss-blight-treant",
  BOSS_IRON_BEAR: "boss-iron-bear",
  BOSS_BLOOD_COUNTESS: "boss-blood-countess",
  BOSS_SERAPH: "boss-seraph",
  BOSS_STONE_TITAN: "boss-stone-titan",
} as const;

export const FADE_OUT_DURATION_MS = 300;
export const FADE_IN_DELAY_MS = 600;
export const FADE_IN_DURATION_MS = 1400;
export const MENU_INTRO_FADE_MS = 2400;
export const MUSIC_MASTER_GAIN = 0.7;

export const SFX_UI_VOLUME = 0.6;
export const SFX_AMBIENCE_VOLUME = 0.12;
export const SFX_VICTORY_VOLUME = 0.8;
export const SFX_DEFEAT_VOLUME = 0.7;

export const SFX_SLICE_DEATH_VOLUME = 0.55;

/** Consecutive card hits in one turn sound higher and heavier, holding at the last step. */
export const HIT_ESCALATION = [
  { rate: 1, volume: 1, weight: 0 },
  { rate: 1.104, volume: 1.1, weight: 0.5 },
  { rate: 1.219, volume: 1.25, weight: 1 },
] as const;

export const SFX_COOLDOWN_MS = 80;
/** Battle sounds still playing when a battle ends fade out instead of stopping dead. */
export const SFX_STOP_FADE_MS = 350;
/** A room's background loop fades out as the player leaves it. */
export const AMBIENCE_FADE_MS = 600;
export const SOUND_PRELOAD_TIMEOUT_MS = 15_000;

export const MUSIC_BOSS_VOLUME_BOOST = 2.6;
export const MUSIC_FADE_TICK_MS = 30;
