import { optimizationFailures, runAllOptimizePipelinesSettled } from "./assets/optimize-pipelines.mjs";
import { syncArtBarrels } from "./sync-art-barrels.mjs";
import { syncVersionMetadata } from "./sync-version-metadata.mjs";
import { preflightSelectedSources } from "./assets/check-asset-outputs.mjs";
import { isMainModule } from "./lib/is-main-module.mjs";

/**
 * Single in-process orchestrator for explicit local asset preparation.
 * The transform pipelines (art, sounds, music, boss idles) are independent — they write
 * to disjoint output directories. The default profile runs them concurrently,
 * and the low-memory profile runs one at a time. Art must finish before the art barrels sync because
 * they regenerate from its manifest.
 *
 * Partial-failure rule: art barrels sync whenever art succeeds, even if another
 * media pipeline fails (barrel output depends only on art). The aggregated error still
 * throws, so a failed run is never silent — but barrels may advance while other media
 * outputs stay stale until the next green run.
 *
 * Build version metadata syncs independently of art: it is owned by the release
 * pipeline (which stamps it post-bump) and refreshed here opportunistically so
 * branch switches don't leave a stale stamp behind.
 */
export async function prepareAssets() {
  if (process.env.ALCHEMY_SKIP_ASSETS === "1") {
    console.log("Skipping asset preparation (ALCHEMY_SKIP_ASSETS=1).");
    return;
  }

  await preflightSelectedSources();
  const results = await runAllOptimizePipelinesSettled();
  const artResult = results.find((result) => result.key === "art");
  const failures = optimizationFailures(results);

  if (artResult?.status === "fulfilled" && artResult.value.ok) {
    try {
      await syncArtBarrels();
    } catch (error) {
      failures.push(new Error(`Generated art synchronization failed: ${String(error)}`, { cause: error }));
    }
  } else {
    console.warn("Skipping generated art barrels because art optimization did not complete successfully.");
  }

  try {
    await syncVersionMetadata();
  } catch (error) {
    failures.push(new Error(`Build version synchronization failed: ${String(error)}`, { cause: error }));
  }

  if (failures.length > 0) {
    throw new AggregateError(failures, failures.map((error) => error.message).join("\n"));
  }
}

if (isMainModule(import.meta.url)) {
  prepareAssets().catch((error) => {
    console.error("Asset preparation failed.");
    console.error(error);
    process.exitCode = 1;
  });
}
