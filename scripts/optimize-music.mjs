import { copyFile } from "node:fs/promises";

import { requireAssetSources } from "./assets/asset-sources.mjs";
import { MUSIC_COPY_CONCURRENCY, MUSIC_SETTINGS } from "./assets/asset-constants.mjs";
import { musicAssets, validateMusicRegistry } from "./assets/music-assets.mjs";
import {
  ensureOutputDir,
  resolvePipelinePaths,
  runManifestPipeline,
  prepareSelectedAsset,
  runOptimizerCli,
} from "./assets/asset-pipeline-runner.mjs";

const { outputDir, manifestPath } = resolvePipelinePaths(import.meta.url, {
  managedKey: "music",
});

export async function optimizeMusic({ check = false } = {}) {
  if (musicAssets.length === 0) {
    const msg = "No music selected in music-assets.mjs.";
    console.error(msg);
    return { ok: false, error: msg };
  }
  await validateMusicRegistry(musicAssets);
  await requireAssetSources(musicAssets);

  await ensureOutputDir(outputDir, { check });

  const result = await runManifestPipeline({
    entries: musicAssets,
    manifestPath,
    outputDir,
    label: "music file",
    concurrency: MUSIC_COPY_CONCURRENCY,
    processEntry: async (file, storedEntry) => {
      const { fresh, entry } = await prepareSelectedAsset(
        file,
        MUSIC_SETTINGS,
        { outputDir, storedEntry, check },
        (source, staged) => copyFile(source, staged),
      );
      return {
        message: `${file.target} ${fresh ? "already up to date" : "copied"}`,
        entry,
      };
    },
    check,
    skipLabel: "music manifest write and orphan sweep",
  });
  if (!result.ok) return result;

  console.log(`Processed ${result.results.length} music files.`);
  return { ok: true };
}

runOptimizerCli(import.meta.url, "Music optimization", optimizeMusic);
