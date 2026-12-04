import { isDeepStrictEqual } from "node:util";
import { resolveEdition } from "../../../game-edition.mjs";
import { mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { UsageError } from "../script-run.mjs";
import { runCommandAsync } from "../run-command.mjs";
import { withReportServer } from "../vite-report-server.mjs";
import { createHash } from "node:crypto";
import { REPO_ROOT, runGit } from "../repository-paths.mjs";

const PLAYTHROUGH_OPTIONS = new Set([
  "--out",
  "--bundle",
  "--manifest",
  "--seeds",
  "--hero",
  "--mode",
  "--difficulty",
  "--resume-at",
  "--runs",
  "--horizon",
  "--max-steps",
  "--max-turns",
  "--policy",
  "--combat-policy",
  "--save",
  "--fixture",
  "--timeout",
  "--baseline",
  "--brewing",
  "--comparison",
]);

export function parsePlaythroughArgs(args = process.argv.slice(2)) {
  const options = {};
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (!PLAYTHROUGH_OPTIONS.has(flag)) throw new UsageError(`Unknown playthrough option: ${flag}`);
    if (!value || value.startsWith("--")) throw new UsageError(`${flag} requires a value`);
    options[flag.slice(2)] ??= value;
  }
  return options;
}

// A killed worker may leave its last JSON write unfinished.
function parseWorkerEvidence(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function readJournalPrefix(path) {
  const entries = [];
  if (!existsSync(path)) return entries;
  for (const line of readFileSync(path, "utf8").trimEnd().split("\n")) {
    if (!line) break;
    const entry = parseWorkerEvidence(line);
    // The worker writes an attempt, then updates the same step after execution.
    if (entry?.step === entries.length || (entries.length > 0 && entry?.step === entries.length - 1)) {
      entries[entry.step] = entry;
    } else {
      console.error("Interrupted journal record; preserving the complete replay prefix.");
      break;
    }
  }
  return entries;
}

export async function runPlaythrough(options = parsePlaythroughArgs()) {
  const {
    bundle: bundlePath,
    manifest: manifestPath,
    save,
    fixture,
    baseline,
    brewing,
    comparison = "exact",
  } = options;
  const integer = (key, fallback) => {
    const n = Number(options[key] ?? fallback);
    if (!Number.isSafeInteger(n) || n < 1) throw new Error(`--${key} must be a positive integer`);
    return n;
  };
  if (process.env.npm_lifecycle_event === "balance:playthrough:replay" && !bundlePath)
    throw new Error("Replay requires --bundle <career.json>");
  if (process.env.npm_lifecycle_event === "balance:playthrough:compare" && !baseline)
    throw new Error("Comparison requires --baseline <playthrough.json>");
  if (bundlePath && (fixture || manifestPath || save)) throw new Error("Replay cannot replace its starting state");
  if (save && fixture) throw new Error("Choose either --save or --fixture");
  if (brewing !== undefined && !["on", "off"].includes(brewing)) throw new Error("--brewing must be on or off");
  if (!["exact", "brewing"].includes(comparison)) throw new Error("--comparison must be exact or brewing");
  if (comparison === "brewing" && !baseline) throw new Error("Brewing comparison requires --baseline");
  if (bundlePath && brewing !== undefined) throw new Error("Replay cannot replace its brewing setting");
  const baselineReport = baseline ? JSON.parse(readFileSync(baseline, "utf8")) : null;
  const defaultDirectory = bundlePath
    ? "reports/playthrough-replay"
    : baselineReport
      ? "reports/playthrough-comparison"
      : "reports/playthrough";
  const reportDir = resolve(options.out ?? defaultDirectory);
  const requestedTimeoutMs = integer("timeout", 120) * 1000;
  const timeoutMs = process.env.CI ? 0 : requestedTimeoutMs;
  const hash = createHash("sha256").update(`edition:${resolveEdition(process.env.ALCHEMY_EDITION)}`);
  const inventory = runGit(REPO_ROOT, [
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "-z",
    "--",
    "src",
    "scripts",
    "package.json",
    "package-lock.json",
    "game-edition.mjs",
  ]);
  if (inventory.status !== 0)
    throw new Error(`Could not inspect playthrough sources: ${inventory.error?.message ?? inventory.stderr}`);
  const sourcePaths = inventory.stdout.split("\0").filter((path) => /\.(?:tsx?|m?js|json)$/.test(path));
  for (const path of [...new Set(sourcePaths)].sort())
    if (existsSync(resolve(REPO_ROOT, path))) hash.update(path).update(readFileSync(resolve(REPO_ROOT, path)));
  const codeIdentity = {
    edition: resolveEdition(process.env.ALCHEMY_EDITION),
    head: execFileSync("git", ["rev-parse", "HEAD"], { cwd: REPO_ROOT, encoding: "utf8" }).trim(),
    sourceHash: hash.digest("hex"),
  };
  if (comparison === "brewing" && baselineReport?.codeIdentity?.sourceHash !== codeIdentity.sourceHash)
    throw new Error("Brewing comparison requires the same code/content identity");
  const bundle = bundlePath ? JSON.parse(readFileSync(bundlePath, "utf8")) : null;
  if (bundle && bundle.version !== 1) throw new Error("Unsupported replay bundle version");
  if (bundle?.codeIdentity && bundle.codeIdentity.sourceHash !== codeIdentity.sourceHash)
    console.info("Code/content differs from the bundle: this replay is a regression experiment.");
  let configs;
  if (manifestPath) {
    configs = JSON.parse(readFileSync(manifestPath, "utf8")).manifest;
  } else if (bundle) {
    configs = [bundle.config];
  } else {
    const careerOptions = {
      hero: options.hero ?? "knight",
      mode: options.mode ?? "campaign",
      difficulty: options.difficulty ?? "difficulty-1",
      ...(options["resume-at"] ? { resumeAt: integer("resume-at", 1) } : {}),
      runs: integer("runs", 2),
      horizon: integer("horizon", 12),
      maxSteps: integer("max-steps", 10000),
      maxTurns: integer("max-turns", 100),
      policy: options.policy ?? "archetype",
      combatPolicy: options["combat-policy"] ?? "greedy-effective-damage",
      brewing: brewing ?? "on",
      ...(save ? { initialSave: JSON.parse(readFileSync(save, "utf8")) } : {}),
    };
    configs = (options.seeds ?? "1").split(",").map((seed) => ({
      seed: /^\d+$/.test(seed.trim()) ? Number(seed) : NaN,
      ...careerOptions,
    }));
  }
  if (!Array.isArray(configs) || configs.length === 0) throw new Error("Scenario manifest must not be empty");
  if (manifestPath && brewing !== undefined) for (const config of configs) config.brewing = brewing;
  // Seeds become report filenames before the worker validates gameplay options.
  // Check the complete batch before writing or replacing any replay evidence.
  for (const config of configs)
    if (!Number.isSafeInteger(config?.seed) || config.seed < 0 || config.seed > 0xffffffff)
      throw new Error("Seed must be an unsigned 32-bit integer");
  mkdirSync(reportDir, { recursive: true });
  const results = [];
  for (const [index, config] of configs.entries()) {
    const prefix = resolve(reportDir, `career-${index}-${config.seed}`);
    const input = `${prefix}.input.json`,
      output = `${prefix}.json`,
      journal = `${prefix}.journal.jsonl`;
    writeFileSync(
      input,
      JSON.stringify({
        config,
        codeIdentity,
        fixture: fixture ?? null,
        ...(bundle ? { replay: bundle.journal, runtimeInputs: bundle.runtimeInputs } : {}),
      }),
    );
    for (const stale of [output, `${output}.start`, `${output}.checkpoint`]) rmSync(stale, { force: true });
    writeFileSync(journal, "");
    const child = await runCommandAsync(
      process.execPath,
      ["scripts/run-playthrough-worker.mjs", input, output, journal],
      {
        cwd: REPO_ROOT,
        timeout: timeoutMs,
        maxBuffer: 2 * 1024 * 1024,
      },
    );
    if (child.status !== 0) {
      const error = child.output.slice(-4000) || `Playthrough worker exited with ${child.status ?? "no exit code"}`;
      const start = existsSync(`${output}.start`) ? parseWorkerEvidence(readFileSync(`${output}.start`, "utf8")) : null;
      const failure = {
        ...(start ?? { version: 1, config }),
        codeIdentity,
        status: "incomplete",
        error,
        journal: readJournalPrefix(journal),
      };
      writeFileSync(output, JSON.stringify(failure, null, 2));
      results.push(failure);
      console.error(`INCOMPLETE seed=${config.seed}: ${error}`);
      if (start) console.error(`Replay: npm run balance:playthrough:replay -- --bundle ${output}`);
      else console.error("Worker stopped before recording a complete starting snapshot.");
    } else {
      const result = JSON.parse(readFileSync(output, "utf8"));
      result.codeIdentity = codeIdentity;
      if (bundle) {
        const comparable = (entry) =>
          JSON.stringify({
            action: entry.action,
            before: entry.before,
            after: entry.after,
            error: entry.error,
            stage: entry.stage,
          });
        // A worker killed before settlement can leave only an attempted-action journal.
        const journalOnly =
          bundle.status === "incomplete" && bundle.outcomes === undefined && bundle.finalSave === undefined;
        const outcomeMatched =
          journalOnly ||
          (isDeepStrictEqual(result.outcomes, bundle.outcomes) &&
            isDeepStrictEqual(result.finalSave, bundle.finalSave));
        const matched =
          outcomeMatched &&
          result.status === bundle.status &&
          result.error === bundle.error &&
          result.journal.length === bundle.journal.length &&
          result.journal.every((entry, index) => comparable(entry) === comparable(bundle.journal[index]));
        result.replay = {
          matched,
          interpretation:
            bundle.codeIdentity?.sourceHash === codeIdentity.sourceHash ? "exact-code" : "regression-experiment",
        };
        console.info(
          matched
            ? "Replay reproduced the recorded outcome and transitions."
            : "Replay diverged from the recorded outcome or transitions.",
        );
      }
      writeFileSync(output, JSON.stringify(result, null, 2));
      results.push(result);
      console.info(
        `${result.status.toUpperCase()} ${config.hero}/${config.mode} seed=${config.seed}: ${result.outcomes.map((x) => `${x.outcome} (${x.rooms} rooms)`).join(", ")}; ${result.journal.length} actions, ${Math.round(result.elapsedMs)}ms${result.error ? `; ${result.error}` : ""}`,
      );
      if (result.status !== "completed")
        console.info(`Replay: npm run balance:playthrough:replay -- --bundle ${output}`);
    }
  }
  const report = {
    version: 1,
    codeIdentity,
    manifest: results.map((result) => result.config),
    planned: configs.length,
    incomplete: results.filter((result) => result.status !== "completed").length,
    completed: results.filter((x) => x.status === "completed").length,
    results,
  };
  writeFileSync(resolve(reportDir, "playthrough.json"), JSON.stringify(report, null, 2));
  await withReportServer(async (server) => {
    const { renderPlaythroughReport, comparePlaythroughReports } = await server.ssrLoadModule(
      "/src/app/playthrough/report.ts",
    );
    const { buildAgentPlaythroughSummary, renderAgentPlaythroughSummaryMarkdown } = await server.ssrLoadModule(
      "/src/app/playthrough/agent-report.ts",
    );
    const { summarizeProgress } = await server.ssrLoadModule("/src/app/playthrough/progress-telemetry.ts");
    const fullResults = results.filter((result) => result.telemetry !== undefined);
    report.progress = summarizeProgress(fullResults);
    const agentSummary = buildAgentPlaythroughSummary(results, {
      planned: report.planned,
      codeIdentity,
      workerFailures: results
        .filter((result) => !result.telemetry)
        .map((result) => result.error ?? "Unknown worker failure"),
    });
    writeFileSync(resolve(reportDir, "playthrough.json"), JSON.stringify(report, null, 2));
    writeFileSync(resolve(reportDir, "agent-summary.json"), JSON.stringify(agentSummary, null, 2));
    writeFileSync(resolve(reportDir, "agent-summary.md"), renderAgentPlaythroughSummaryMarkdown(agentSummary));
    writeFileSync(
      resolve(reportDir, "playthrough.html"),
      renderPlaythroughReport(
        fullResults,
        report.planned,
        results.filter((result) => !result.telemetry).map((result) => result.error),
        agentSummary,
      ),
    );
    if (baseline) {
      writeFileSync(
        resolve(reportDir, "comparison.json"),
        JSON.stringify(comparePlaythroughReports(baselineReport.results, results, comparison), null, 2),
      );
    }
  });
  console.info(
    `Careers: ${report.completed}/${report.planned} completed. Agent summary: ${resolve(reportDir, "agent-summary.md")}. Report: ${reportDir}`,
  );
  if (results.some((result) => (bundle ? !result.replay?.matched : result.status !== "completed"))) {
    console.error(
      results
        .filter((x) => x.status !== "completed")
        .map((x) => x.error)
        .join("\n"),
    );
    process.exitCode = 1;
  }
}
