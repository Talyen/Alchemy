import fs from "node:fs";
import path from "node:path";
import { confirmedExpiringRuns, RETENTION_BATCH_LIMIT } from "./report-retention.mjs";

const POLICY = "managed-runs-v1";

// Existing bundles predate this contract and may contain unique evidence.
// A producer writes the marker only after it has completed the entire copy.
export function pruneIntegratedRuns(root, { now = Date.now(), dryRun = false } = {}) {
  const reports = path.join(root, "reports");
  const bundles = path.join(reports, "integrations");
  for (const dir of [root, reports, bundles]) {
    const stat = fs.lstatSync(dir, { throwIfNoEntry: false });
    if (!stat?.isDirectory() || stat.isSymbolicLink()) return [];
    if (fs.existsSync(path.join(dir, ".retention-keep")) || fs.existsSync(path.join(dir, ".retention-owner.json")))
      return [];
  }
  const removed = [];
  for (const entry of fs.readdirSync(bundles, { withFileTypes: true })) {
    if (removed.length >= RETENTION_BATCH_LIMIT) break;
    if (!entry.isDirectory() || entry.isSymbolicLink() || /trailer/iu.test(entry.name)) continue;
    const bundle = path.join(bundles, entry.name);
    try {
      const markerPath = path.join(bundle, "integration.json");
      const markerStat = fs.lstatSync(markerPath);
      if (!markerStat.isFile() || markerStat.isSymbolicLink() || markerStat.size > 256_000) continue;
      const marker = JSON.parse(fs.readFileSync(markerPath, "utf8"));
      if (
        marker.retentionPolicy !== POLICY ||
        typeof marker.branch !== "string" ||
        !/^agent\/[a-z0-9-]+$/u.test(marker.branch) ||
        !/^[a-f0-9]{40,64}$/u.test(marker.commit ?? "") ||
        typeof marker.originalCheckout !== "string" ||
        /trailer/iu.test(marker.branch + marker.originalCheckout) ||
        !Array.isArray(marker.evidence) ||
        marker.evidence.some((entry) => typeof entry !== "string" || /trailer/iu.test(entry))
      )
        continue;
      const options = { now, maxExpiring: RETENTION_BATCH_LIMIT - removed.length, preserveTrailerRuns: true };
      for (const candidate of confirmedExpiringRuns(bundle, options)) {
        const target = path.join(bundle, candidate.path);
        if (!dryRun) fs.rmSync(target, { recursive: true });
        removed.push({ path: path.relative(root, target), bytes: candidate.logicalBytes });
      }
    } catch {
      // Unknown, incomplete, linked or concurrently changed evidence remains.
    }
  }
  return removed;
}
