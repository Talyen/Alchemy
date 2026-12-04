#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { parseKnownFlags } from "./lib/cli-args.mjs";
import { REPO_ROOT } from "./lib/repository-paths.mjs";
import { isMainModule } from "./lib/is-main-module.mjs";

export function parseShowRunsArgs(argv) {
  const { values, rest } = parseKnownFlags(argv, { last: { takesValue: true }, status: { takesValue: true } });
  if (rest.length) throw new Error(`Unexpected argument: ${rest[0]}`);
  const last = Number(values.get("last")?.at(-1) ?? 10);
  const status = values.get("status")?.at(-1);
  if (!Number.isInteger(last) || last < 1) throw new Error("--last must be a positive integer");
  if (status !== undefined && !["passed", "failed", "unknown", "missing-report"].includes(status)) {
    throw new Error(`Unknown status: ${status}`);
  }
  return { last, status };
}

export function readRecentRuns(rootDir, options = {}) {
  const runsDir = path.join(rootDir, "reports", "runs");
  if (!fs.existsSync(runsDir)) return [];
  return fs
    .readdirSync(runsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .flatMap((entry) => {
      try {
        const record = JSON.parse(fs.readFileSync(path.join(runsDir, entry.name, "run.json"), "utf8"));
        return record && typeof record === "object" ? [record] : [];
      } catch {
        return [];
      }
    })
    .filter((record) => !options.status || record.status === options.status)
    .sort((a, b) => String(a.generatedAt).localeCompare(String(b.generatedAt)))
    .slice(-(options.last ?? 10));
}

function formatPrimaryEvidence(rootDir, artifacts) {
  const primary = Array.isArray(artifacts)
    ? artifacts.filter((artifact) => artifact?.role === "primary" && typeof artifact.path === "string" && artifact.path)
    : [];
  if (!primary.length) return "no primary evidence";
  const available = primary.filter((artifact) => fs.existsSync(path.resolve(rootDir, artifact.path)));
  const first = available[0] ?? primary[0];
  const pointer = first.path + (primary.length > 1 ? ` (+${primary.length - 1} more)` : "");
  if (!available.length) return `evidence pruned/missing; ${pointer}`;
  if (available.length === primary.length) return `evidence available; ${pointer}`;
  return `${available.length}/${primary.length} primary files available; ${pointer}`;
}

export function formatRecentRun(rootDir, record) {
  const counts = record.counts
    ? Object.entries(record.counts)
        .map(([key, value]) => `${key} ${value}`)
        .join(", ")
    : "no counts";
  const summary =
    String(record.summary ?? "")
      .replaceAll(/\s+/gu, " ")
      .slice(0, 160) || "—";
  return `${record.generatedAt} | ${record.runId} | ${record.status} | ${record.command} | ${counts} | ${formatPrimaryEvidence(rootDir, record.artifacts)} | ${summary}`;
}

export function main(argv = process.argv.slice(2), rootDir = REPO_ROOT) {
  try {
    const options = parseShowRunsArgs(argv);
    const runs = readRecentRuns(rootDir, options);
    if (runs.length === 0) {
      console.log("No matching run records under reports/runs.");
      return 0;
    }
    for (const run of runs) console.log(formatRecentRun(rootDir, run));
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 2;
  }
}

if (isMainModule(import.meta.url)) process.exitCode = main();
