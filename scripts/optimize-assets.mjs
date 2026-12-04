import path from "node:path";

import sharp from "sharp";

import { gearAssets } from "./assets/gear-assets.mjs";
import { resolveAssetSource, requireAssetSources } from "./assets/asset-sources.mjs";
import { staticAssets, validateAssetRegistry } from "./assets/asset-manifest.mjs";
import { ART_TRANSFORM_CONCURRENCY, artTransformSettings, LOW_MEMORY_ASSETS } from "./assets/asset-constants.mjs";
import {
  ensureOutputDir,
  resolvePipelinePaths,
  runManifestPipeline,
  prepareSelectedAsset,
  runOptimizerCli,
} from "./assets/asset-pipeline-runner.mjs";

const { outputDir, manifestPath } = resolvePipelinePaths(import.meta.url, {
  managedKey: "art",
});

export { artTransformSettings };

function applyArtTransform(image, settings) {
  return image
    .resize({ width: settings.width, fit: settings.fit, withoutEnlargement: settings.withoutEnlargement })
    .webp({
      quality: settings.quality,
      alphaQuality: settings.alphaQuality,
      effort: settings.effort,
      lossless: settings.lossless ?? false,
    });
}

async function validateTransparency(filename, label) {
  // metadata() reads headers only (cheap); stats() is the single full decode.
  const image = sharp(filename);
  const { hasAlpha } = await image.metadata();
  if (hasAlpha) {
    const { channels } = await image.stats();
    const alpha = channels.at(-1);
    if (alpha.min === 0 && alpha.max > 0) return;
  }
  throw new Error(
    `${label} requires fully transparent pixels and visible artwork; an alpha channel or painted checkerboard alone is insufficient.`,
  );
}

/**
 * @param {{ source: string, target: string, width: number, quality: number, requiresTransparency?: boolean }} asset
 * @param {import("./assets/asset-manifest-cache.mjs").ManifestEntry | undefined} storedEntry
 */
async function optimizeAsset(asset, storedEntry, check) {
  const sourcePath = resolveAssetSource(asset.source);
  const outputPath = path.join(outputDir, asset.target);
  const settings = artTransformSettings(asset);
  // Source validation stays ahead of the freshness gate: an invalid source
  // must fail with its specific reason even in check mode, where a stale
  // output would otherwise report a generic staleness error first.
  if (asset.requiresTransparency) await validateTransparency(sourcePath, `Source ${asset.source}`);
  const { fresh, entry } = await prepareSelectedAsset(
    asset,
    settings,
    { sourcePath, outputDir, storedEntry, check },
    async (source, temporaryPath) => {
      await applyArtTransform(sharp(source), settings).toFile(temporaryPath);
      if (asset.requiresTransparency) await validateTransparency(temporaryPath, `Prepared ${asset.target}`);
    },
  );
  // Fresh-hit output re-validation is intentional tamper-evidence (pinned by
  // art-transparency.test.ts): committed outputs are binary blobs reviewers
  // cannot eyeball, so a corrupted output with a matching manifest hash must
  // still fail rather than ship broken transparency silently.
  if (fresh && asset.requiresTransparency) await validateTransparency(outputPath, `Prepared ${asset.target}`);
  return {
    message: `${asset.target} ${fresh ? "already up to date" : "optimized"}`,
    entry,
  };
}

export async function optimizeAssets({ check = false } = {}) {
  if (LOW_MEMORY_ASSETS) {
    sharp.concurrency(1);
    sharp.cache({ memory: 16, files: 0, items: 20 });
  }
  const allAssets = [...staticAssets, ...gearAssets];
  await validateAssetRegistry(allAssets);
  await requireAssetSources(allAssets);

  await ensureOutputDir(outputDir, { check });

  const result = await runManifestPipeline({
    entries: allAssets,
    manifestPath,
    outputDir,
    label: "optimized asset",
    concurrency: ART_TRANSFORM_CONCURRENCY,
    processEntry: (asset, storedEntry) => optimizeAsset(asset, storedEntry, check),
    check,
    skipLabel: "art manifest write and orphan sweep",
  });
  if (!result.ok) return result;

  console.log(
    `${check ? "Checked" : "Optimized"} ${result.results.length} art assets (${gearAssets.length} gear and slot backgrounds).`,
  );
  return { ok: true };
}

runOptimizerCli(import.meta.url, "Asset optimization", optimizeAssets);
