import { performance } from "node:perf_hooks";
import { spawn, execFileSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";
import { holdBalanceLock } from "./lib/balance-lock.mjs";

const root = resolve(import.meta.dirname, "..");
if (
  process.env.ALCHEMY_BALANCE_SHARD_COUNT ||
  process.env.ALCHEMY_BALANCE_SHARD_INDEX ||
  process.env.ALCHEMY_BALANCE_MERGE_DIR
)
  throw new Error("The local supervisor requires an unsharded checkpoint");
const checkpoint = resolve(root, process.env.ALCHEMY_BALANCE_CHECKPOINT ?? "reports/balance-batches");
const commonDir = resolve(
  root,
  execFileSync("git", ["rev-parse", "--git-common-dir"], { cwd: root, encoding: "utf8" }).trim(),
);
const lane = process.env.ALCHEMY_HEAVY_LANE ?? resolve(dirname(commonDir), "..", ".coordination/heavy_lane.py");
const owner = process.env.ALCHEMY_BALANCE_OWNER ?? `balance-supervisor-${process.pid}`;
holdBalanceLock(resolve(checkpoint, ".supervisor.lock"), "Supervisor", owner);

function checkpointProgress(dir) {
  let progress = "";
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    // The report is rendered again on retry. Only resumable data counts as progress.
    if (entry.isDirectory() && entry.name !== "report") progress += checkpointProgress(path);
    else if (entry.isFile() && entry.name.endsWith(".json")) {
      const stat = statSync(path);
      progress += `${path}:${stat.size}:${stat.mtimeMs};`;
    }
  }
  return progress;
}
let child;
let stopped = false;
let progress = checkpointProgress(checkpoint);
let stalledLeases = 0;
const abort = new globalThis.AbortController();
for (const signal of ["SIGINT", "SIGTERM"])
  process.once(signal, () => {
    stopped = true;
    abort.abort();
    child?.kill(signal);
  });

while (!stopped) {
  let complete = false;
  let admissionRecorded = false;
  const queueStarted = performance.now();
  child = spawn(
    "python3",
    [
      lane,
      "--owner",
      owner,
      "--wait",
      "900",
      "--timeout",
      "300",
      "--",
      process.execPath,
      "scripts/run-balance-batches.mjs",
    ],
    {
      cwd: root,
      env: { ...process.env, ALCHEMY_BALANCE_BATCH_GROUPS: "1000000", ALCHEMY_BALANCE_BATCH_MS: "240000" },
      stdio: ["ignore", "pipe", "inherit"],
    },
  );
  child.stdout.pipe(process.stdout, { end: false });
  createInterface({ input: child.stdout, crlfDelay: Infinity }).on("line", (line) => {
    if (!admissionRecorded && line.startsWith("Heavy lane admitted ")) {
      console.info(`[balance timings] laneWaitMs=${Math.round(performance.now() - queueStarted)}`);
      admissionRecorded = true;
    }
    if (line.startsWith("Balance report complete:")) complete = true;
  });
  const code = await new Promise((resolveExit, reject) => {
    child.once("error", reject);
    child.once("close", (status, signal) => resolveExit(status ?? (signal ? 128 : 1)));
  });
  child = undefined;
  if (stopped) break;
  if (code === 0 && complete) break;
  if (code === 75) {
    console.info(`[balance timings] laneWaitMs=${Math.round(performance.now() - queueStarted)}`);
    console.info("Heavy lane admission expired; retrying in five minutes.");
    try {
      await delay(300000, undefined, { signal: abort.signal });
    } catch (error) {
      if (error.name !== "AbortError") throw error;
    }
    continue;
  }
  if (code !== 0 && code !== 124)
    throw new Error(`Balance batch failed with exit status ${code}; checkpoint preserved`);
  const nextProgress = checkpointProgress(checkpoint);
  stalledLeases = nextProgress === progress ? stalledLeases + 1 : 0;
  progress = nextProgress;
  if (stalledLeases >= 3)
    throw new Error("Three consecutive batches without checkpoint progress; investigation required");
  if (code === 124) console.error("Batch timed out; retrying with the same deadline and checkpoint.");
}
if (stopped) process.exitCode = 130;
