import { optimizeAssets } from "../optimize-assets.mjs";
import { optimizeMusic } from "../optimize-music.mjs";
import { optimizeSounds } from "../optimize-sounds.mjs";
import { optimizeBossIdles } from "../optimize-boss-idles.mjs";
import { mapPool } from "../lib/map-pool.mjs";
import { LOW_MEMORY_ASSETS } from "./asset-constants.mjs";

const OPTIMIZE_PIPELINES = [
  { key: "bossIdles", run: optimizeBossIdles },
  { key: "art", run: optimizeAssets },
  { key: "sound", run: optimizeSounds },
  { key: "music", run: optimizeMusic },
];

export async function runAllOptimizePipelinesSettled(options) {
  const concurrency = LOW_MEMORY_ASSETS ? 1 : OPTIMIZE_PIPELINES.length;
  return mapPool(OPTIMIZE_PIPELINES, concurrency, async ({ key, run }) => {
    try {
      return { key, status: "fulfilled", value: await run(options) };
    } catch (reason) {
      return { key, status: "rejected", reason };
    }
  });
}

export function optimizationFailures(results) {
  return results.flatMap((result) => {
    if (result.status === "fulfilled" && result.value?.ok) return [];
    const reason = result.status === "rejected" ? result.reason : (result.value?.error ?? "failed");
    const detail = reason instanceof Error ? reason.message : String(reason);
    return [new Error(`${result.key}: ${detail}`, { cause: reason })];
  });
}

export async function runAllOptimizePipelines(options) {
  const results = await runAllOptimizePipelinesSettled(options);
  const failures = optimizationFailures(results);
  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      `Asset optimization failed: ${failures.map((error) => error.message).join("\n")}`,
    );
  }
  return results.map((result) => result.value);
}
