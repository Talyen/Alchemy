import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rename, rm } from "node:fs/promises";
import path from "node:path";
import ffmpegPath from "ffmpeg-static";
import { bossIdleAssets, bossIdleMasters, validateBossIdleRegistry } from "./assets/boss-idle-assets.mjs";
import { resolveAssetSource, requireAssetSources } from "./assets/asset-sources.mjs";
import {
  ASSET_SCHEMA_VERSION,
  BOSS_IDLE_SETTINGS,
  BOSS_IDLE_CONCURRENCY,
  bossIdleTransformSettings,
} from "./assets/asset-constants.mjs";
import {
  commitManifest,
  loadManifest,
  resolveSourceHash,
  isOutputFresh,
  withOutputHash,
  writeManifestIfChanged,
  selectionHash,
} from "./assets/asset-manifest-cache.mjs";
import { ensureOutputDir, resolvePipelinePaths } from "./assets/asset-pipeline-runner.mjs";
import { runPipelineScript, UsageError } from "./lib/script-run.mjs";
import { parseKnownFlags } from "./lib/cli-args.mjs";
import { mapPool } from "./lib/map-pool.mjs";

const execFileAsync = promisify(execFile);
const { outputDir, manifestPath } = resolvePipelinePaths(import.meta.url, { managedKey: "bossIdles" });

async function probeVideo(file, fields) {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-select_streams",
    "v:0",
    "-show_entries",
    `stream=${fields}`,
    "-of",
    "json",
    file,
  ]);
  return JSON.parse(stdout).streams[0];
}

// Validate every staged variant before publishing any of this master's outputs.
async function encodeBossIdle(master, sourcePath, variants, temporary) {
  if (!ffmpegPath) throw new Error("ffmpeg-static binary not found. Run npm install.");
  // Probe only for regeneration. Ordinary freshness checks need no system FFprobe.
  const video = await probeVideo(sourcePath, "width,height,duration");
  const duration = Number(video?.duration);
  const frames = Math.round(duration * BOSS_IDLE_SETTINGS.fps);
  if (video?.width !== 1920 || video?.height !== 1080 || !Number.isFinite(duration) || duration <= 0)
    throw new Error(`Boss idle master must be finite 1920×1080 video: ${master.source}`);
  const branches = variants.map((_, index) => `[v${index}]`).join("");
  const graph = [
    `[0:v]setpts=PTS-STARTPTS,tpad=stop_mode=clone:stop_duration=0.125,${BOSS_IDLE_SETTINGS.interpolation},split=${variants.length}${branches}`,
    ...variants.map(
      (asset, index) =>
        `[v${index}]scale=${asset.width}:${(asset.width * 9) / 16}:flags=${BOSS_IDLE_SETTINGS.downsample}[out${index}]`,
    ),
  ].join(";");
  const args = ["-v", "error", "-y", "-filter_complex_threads", "1", "-i", sourcePath, "-filter_complex", graph];
  for (const [index, asset] of variants.entries())
    args.push(
      "-map",
      `[out${index}]`,
      "-an",
      "-t",
      String(duration),
      "-frames:v",
      String(frames),
      "-c:v",
      BOSS_IDLE_SETTINGS.codec,
      "-preset",
      BOSS_IDLE_SETTINGS.preset,
      "-crf",
      String(BOSS_IDLE_SETTINGS.crf),
      "-pix_fmt",
      "yuv420p",
      "-threads",
      "2",
      "-movflags",
      "+faststart",
      path.join(temporary, asset.target),
    );
  console.log(
    `Preparing ${master.target}: ${BOSS_IDLE_SETTINGS.fps} fps at ${variants.map((asset) => asset.width).join("/")}px`,
  );
  await execFileAsync(ffmpegPath, args, { maxBuffer: 1024 * 1024 });
  for (const asset of variants) {
    const prepared = await probeVideo(
      path.join(temporary, asset.target),
      "width,height,codec_name,pix_fmt,avg_frame_rate,nb_frames",
    );
    if (
      prepared?.width !== asset.width ||
      prepared?.height !== (asset.width * 9) / 16 ||
      prepared?.codec_name !== "h264" ||
      prepared?.pix_fmt !== "yuv420p" ||
      prepared?.avg_frame_rate !== `${BOSS_IDLE_SETTINGS.fps}/1` ||
      Number(prepared?.nb_frames) !== frames
    )
      throw new Error(`Incomplete or incorrectly encoded boss idle: ${asset.target}`);
  }
}

export async function optimizeBossIdles({ check = false, boss } = {}) {
  await validateBossIdleRegistry();
  const masters = boss ? bossIdleMasters.filter((asset) => asset.target.startsWith(`${boss}-idle-`)) : bossIdleMasters;
  if (!masters.length) throw new UsageError(`Unknown animated boss: ${boss}`);
  await requireAssetSources(masters);
  await ensureOutputDir(outputDir, { check });
  const previous = await loadManifest(manifestPath);
  const next = { ...previous };
  let publication = Promise.resolve();
  // Publish complete masters serially; low-memory also serializes optical flow.
  await mapPool(masters, check ? 1 : BOSS_IDLE_CONCURRENCY, async (master) => {
    const sourcePath = resolveAssetSource(master.source);
    const variants = bossIdleAssets.filter((asset) => asset.source === master.source);
    const entries = await Promise.all(
      variants.map(async (asset) => {
        const settings = bossIdleTransformSettings(asset);
        const sourceEntry = await resolveSourceHash(sourcePath, settings, ASSET_SCHEMA_VERSION);
        const fresh = await isOutputFresh(path.join(outputDir, asset.target), previous[asset.target], sourceEntry.hash);
        return { asset, selection: selectionHash(asset, settings), sourceEntry, fresh };
      }),
    );
    const clipsCurrent = entries.every((entry) => entry.fresh);
    if (clipsCurrent) {
      const stale = entries.find(({ asset, selection }) => previous[asset.target].selectionHash !== selection);
      if (!stale) return;
      if (check) throw new Error(`Stale boss idle selection: ${stale.asset.target}`);
    } else if (check) {
      throw new Error(`Stale prepared boss idle: ${master.target}`);
    }
    const temporary = clipsCurrent ? null : await mkdtemp(path.join(path.dirname(outputDir), ".boss-idle-prepare-"));
    try {
      if (temporary) await encodeBossIdle(master, sourcePath, variants, temporary);
      publication = publication.then(async () => {
        for (const { asset, selection, sourceEntry } of entries) {
          let entry = previous[asset.target];
          if (temporary) {
            const staged = path.join(temporary, asset.target);
            entry = await withOutputHash(sourceEntry, staged);
            await rename(staged, path.join(outputDir, asset.target));
          }
          next[asset.target] = { ...entry, selectionHash: selection };
        }
        // Checkpoint complete masters; partial preparation retains every other clip.
        await writeManifestIfChanged(manifestPath, next);
      });
      await publication;
    } finally {
      if (temporary) await rm(temporary, { recursive: true, force: true });
    }
  });
  if (!boss) {
    const manifest = Object.fromEntries(bossIdleAssets.map(({ target }) => [target, next[target]]));
    await commitManifest(manifestPath, manifest, { outputDir, check });
  }
  return { ok: true };
}

runPipelineScript(import.meta.url, "Boss idle preparation", () => {
  const { flags, values, rest } = parseKnownFlags(process.argv.slice(2), { check: {}, boss: { takesValue: true } });
  if (rest.length) throw new UsageError(`Unexpected preparation arguments: ${rest.join(", ")}`);
  return optimizeBossIdles({
    check: flags.has("check"),
    ...(values.has("boss") ? { boss: values.get("boss").at(-1) } : {}),
  });
});
