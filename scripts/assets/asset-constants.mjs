import os from "node:os";

export const ASSET_SCHEMA_VERSION = 4;

const SHARP_DEFAULTS = Object.freeze({
  alphaQuality: 90,
  effort: 6,
  fit: "inside",
  withoutEnlargement: true,
  format: "webp",
});

export function artTransformSettings({ width, quality, lossless = false, requiresTransparency = false }) {
  return {
    width,
    quality,
    ...SHARP_DEFAULTS,
    ...(lossless ? { lossless: true } : {}),
    ...(requiresTransparency ? { requiresTransparency: true } : {}),
  };
}

const profile = process.env.ALCHEMY_ASSET_PROFILE ?? "default";
if (!["default", "low-memory"].includes(profile)) throw new Error(`Unknown ALCHEMY_ASSET_PROFILE: ${profile}`);
export const LOW_MEMORY_ASSETS = profile === "low-memory";
const ciCap = LOW_MEMORY_ASSETS ? 2 : process.env.CI ? 4 : 6;
export const BOSS_IDLE_CONCURRENCY = LOW_MEMORY_ASSETS ? 1 : 2;

/**
 * Single concurrency knob for every asset pipeline. ALCHEMY_ASSET_CONCURRENCY
 * overrides normal preparation; low-memory keeps at most two image jobs and
 * one boss interpolation job active. Runtime quality settings stay identical.
 */
export function resolveAssetConcurrency(fallback) {
  const override = Number(process.env.ALCHEMY_ASSET_CONCURRENCY ?? "");
  if (Number.isFinite(override) && override > 0 && override <= Number.MAX_SAFE_INTEGER)
    return Math.max(1, Math.min(LOW_MEMORY_ASSETS ? ciCap : Number.MAX_SAFE_INTEGER, Math.floor(override)));
  return Math.min(ciCap, fallback);
}

export const ART_TRANSFORM_CONCURRENCY = resolveAssetConcurrency(Math.max(1, os.cpus().length - 1) || ciCap);

export const SOUND_TRANSFORM_CONCURRENCY = resolveAssetConcurrency(4);

export const MUSIC_COPY_CONCURRENCY = resolveAssetConcurrency(4);

export const VALIDATION_CONCURRENCY = resolveAssetConcurrency(16);

/**
 * Single source of truth for complete art presets, including per-image tuning.
 */
export const ART_PRESETS = Object.freeze({
  card: Object.freeze({ width: 420, quality: 80 }),
  cardHaste: Object.freeze({ width: 420, quality: 88 }),
  cardManaCrystal: Object.freeze({ width: 420, quality: 88 }),
  cardMixedPotion: Object.freeze({ width: 420, quality: 84 }),
  cardPlaceholder: Object.freeze({ width: 420, quality: 60 }),
  talent: Object.freeze({ width: 420, quality: 82 }),
  boon: Object.freeze({ width: 420, quality: 82 }),
  marketing: Object.freeze({ width: 2560, quality: 90 }),
  hero: Object.freeze({ width: 720, quality: 82 }),
  enemy: Object.freeze({ width: 720, quality: 82 }),
  enemyPlaceholder: Object.freeze({ width: 720, quality: 60 }),
  destination: Object.freeze({ width: 900, quality: 84 }),
  gameMode: Object.freeze({ width: 900, quality: 82 }),
  homestead: Object.freeze({ width: 900, quality: 82 }),
  mystery: Object.freeze({ width: 900, quality: 84 }),
  difficulty: Object.freeze({ width: 720, quality: 82 }),
  difficultyPlaceholder: Object.freeze({ width: 720, quality: 60 }),
  resource: Object.freeze({ width: 256, quality: 90 }),
  manaDock: Object.freeze({ width: 3840, quality: 100, lossless: true }),
  manaDockCrystal: Object.freeze({ width: 512, quality: 100, lossless: true }),
  logo: Object.freeze({ width: 1200, quality: 84 }),
  crafting: Object.freeze({ width: 420, quality: 82 }),
  cursor: Object.freeze({ width: 26, quality: 90 }),
  gear: Object.freeze({ width: 420, quality: 82 }),
});

const LOUDNORM_FILTER = "loudnorm=I=-16:TP=-1.5:LRA=11";
const VORBIS_QUALITY = "4";
export const MP3_FALLBACK_SETTINGS = Object.freeze({
  codec: "libmp3lame",
  quality: "4",
  stripVideo: true,
});
export const SOUND_ENTRY_OWNERS = Object.freeze({ generated: "generated", curated: "curated" });
// Curated sounds hash a constant on purpose: tuning VORBIS_QUALITY/LOUDNORM_FILTER
// invalidates generated outputs but never curated commits (they ship as-is).
export const CURATED_SOUND_SETTINGS = Object.freeze({ mode: "curated" });

export function soundTransformSettings(sourceExt) {
  if (sourceExt === ".ogg") return { mode: "copy" };
  return {
    mode: "convert",
    codec: "libvorbis",
    quality: VORBIS_QUALITY,
    af: LOUDNORM_FILTER,
    stripVideo: true,
  };
}

export const MUSIC_SETTINGS = Object.freeze({ mode: "copy" });
export const BOSS_IDLE_SETTINGS = Object.freeze({
  codec: "libx264",
  crf: 17,
  preset: "slow",
  fps: 60,
  interpolation: "minterpolate=fps=60:mi_mode=mci:mc_mode=aobmc:me_mode=bilat:me=hexbs:search_param=16:vsbmc=1",
  downsample: "area",
  stripAudio: true,
  faststart: true,
});
export function bossIdleTransformSettings(asset) {
  return { ...BOSS_IDLE_SETTINGS, width: asset.width };
}
export const MANIFEST_BASENAME = ".asset-hashes.json";

/**
 * Managed output directories. Each pipeline owns its directory outright: the
 * published hash manifest is the complete inventory and anything else is swept
 * as an orphan. Sounds is the only pipeline with committed files that have no
 * raw source (curated OGGs), and those are tracked as manifest entries with a
 * `curated` owner rather than as directory exceptions.
 */
export const MANAGED_DIRS = Object.freeze({
  art: Object.freeze({ dir: "src/assets/optimized" }),
  sounds: Object.freeze({ dir: "public/sounds" }),
  music: Object.freeze({ dir: "public/Music" }),
  bossIdles: Object.freeze({ dir: "src/assets/boss-idles" }),
});

export const GENERATED_OUTPUTS = Object.freeze({
  assets: "src/lib/game-data/assets.generated.ts",
  versionMetadata: "src/lib/validation/metadata.generated.ts",
});
