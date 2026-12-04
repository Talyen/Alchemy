#!/usr/bin/env node
// Removes local Alchemy build/test artifacts and optionally stops stale E2E preview servers.
// Depends on scripts/lib/clean-dev-artifacts.mjs and scripts/stop-dev-server.mjs ownership guards.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { withArtifactGuard } from "./lib/artifact-guard.mjs";
import { isMainModule } from "./lib/is-main-module.mjs";
import { STALE_TEST_PORTS } from "./lib/dev-port.mjs";
import { stopStaleTestPorts } from "./stop-dev-server.mjs";
import {
  BUILD_ARTIFACT_DIRS,
  DEFAULT_ARTIFACT_DIRS,
  formatBytes,
  listArtifactDirsToRemove,
  measurePath,
  removePath,
} from "./lib/clean-dev-artifacts.mjs";

const currentFile = fileURLToPath(import.meta.url);
const rootDir = path.resolve(path.dirname(currentFile), "..");
/**
 * @param {string[]} argv
 */
export function parseCleanArgs(argv) {
  const supportedFlags = new Set([
    "--help",
    "-h",
    "--builds",
    "--reports",
    "--caches",
    "--all",
    "--processes",
    "--include-dev-port",
    "--dry-run",
  ]);
  const flags = new Set();
  const unknownFlags = [];
  const unexpectedArgs = [];

  for (const arg of argv) {
    if (supportedFlags.has(arg)) flags.add(arg);
    else if (arg.startsWith("-")) unknownFlags.push(arg);
    else unexpectedArgs.push(arg);
  }

  if (unknownFlags.length > 0) {
    throw new Error(`Unknown flags: ${unknownFlags.join(", ")}`);
  }
  if (unexpectedArgs.length > 0) {
    throw new Error(`Unexpected arguments: ${unexpectedArgs.join(", ")}`);
  }

  const help = flags.has("--help") || flags.has("-h");
  const builds = flags.has("--builds") || flags.has("--all");
  const processes = flags.has("--processes") || flags.has("--all");
  const reports = flags.has("--reports") || flags.has("--all");
  const caches = flags.has("--caches") || flags.has("--all");
  const includeDevPort = flags.has("--include-dev-port");
  const dryRun = flags.has("--dry-run");

  return { help, builds, reports, caches, processes, includeDevPort, dryRun };
}

function printHelp() {
  console.log(`Usage: node scripts/clean-dev-artifacts.mjs [options]

Removes rebuildable Alchemy caches. Evidence, tool environments and builds require explicit selectors.
Preview artifacts eligible for automatic expiry with npm run prune:transient -- --dry-run.

Options:
  --builds             Also remove ${BUILD_ARTIFACT_DIRS.join(" + ")}
  --reports            Also remove reports and test evidence (inspect first)
  --caches             Also remove .cache tool environments (stop their owners first)
  --processes          Stop Alchemy-owned listeners on ports ${STALE_TEST_PORTS.join(", ")}
  --include-dev-port   With --processes, also stop the Vite dev port (ALCHEMY_DEV_PORT / 5173)
  --all                Shorthand for --builds --reports --caches --processes
  --dry-run            Print what would be removed without deleting
  -h, --help           Show this help

Default targets:
  ${DEFAULT_ARTIFACT_DIRS.join(", ")}
`);
}

/**
 * @param {{ builds?: boolean, reports?: boolean, caches?: boolean, processes?: boolean, includeDevPort?: boolean, dryRun?: boolean }} options
 */
export async function runClean(options = {}) {
  const builds = options.builds === true;
  const processes = options.processes === true;
  const includeDevPort = options.includeDevPort === true;
  const dryRun = options.dryRun === true;

  const { targets, freedBytes } = await withArtifactGuard(
    rootDir,
    ({ active }) => {
      if (active) throw new Error("Artifact tool is active; cleanup refused to preserve its output.");
      const targets = listArtifactDirsToRemove(rootDir, { builds, reports: options.reports, caches: options.caches });
      let freedBytes = 0;

      if (targets.length === 0) {
        console.log("No matching artifact directories present.");
      } else {
        for (const absolutePath of targets) {
          const measured = measurePath(absolutePath);
          freedBytes += measured.bytes;
          const relative = path.relative(rootDir, absolutePath) || absolutePath;
          if (dryRun) {
            console.log(`[dry-run] Would remove ${relative} (${formatBytes(measured.bytes)})`);
            continue;
          }
          removePath(absolutePath);
          console.log(`Removed ${relative} (${formatBytes(measured.bytes)})`);
        }
      }

      return { targets, freedBytes };
    },
    { dryRun },
  );

  if (processes) {
    await stopStaleTestPorts({ projectRoot: rootDir, includeDevPort, dryRun });
  }

  if (!dryRun && targets.length > 0) {
    console.log(`Freed about ${formatBytes(freedBytes)}.`);
  }

  return { removed: targets, freedBytes };
}

async function main() {
  const options = parseCleanArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }
  if (options.includeDevPort && !options.processes) {
    console.warn("--include-dev-port has no effect without --processes (or --all).");
  }
  await runClean(options);
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
