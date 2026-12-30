#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { reportFailureIndex } from "./lib/verification/playwright-diagnostics.mjs";
import { writeCurrentRun } from "./lib/verification/current-run.mjs";
import {
  formatPlaywrightSummaryMarkdown,
  formatPlaywrightShardTimings,
  summarizePlaywrightReport,
} from "./lib/verification/playwright-summary.mjs";
import { formatVitestSummaryMarkdown, summarizeVitestReport } from "./lib/verification/vitest-summary.mjs";
import { missingReportMarkdown, readJsonReport } from "./lib/verification/report-summary.mjs";
import { defineScript } from "./lib/script-run.mjs";

const DEFAULT_VITEST_REPORT = "reports/vitest-timings.json";
const DEFAULT_PLAYWRIGHT_REPORT = "reports/playwright-results.json";

function publishCiSummary({ markdown, ...record }) {
  const run = writeCurrentRun({ rootDir: process.cwd(), ...record });
  const output = process.env.GITHUB_STEP_SUMMARY;
  const pointer = `${markdown}\n_Run: \`${run.runId}\` · Current pointer: \`reports/current-run.md\`_\n`;
  if (output) fs.appendFileSync(output, pointer);
  else process.stdout.write(pointer);
}

function vitestResult(data) {
  const result = summarizeVitestReport(data, { runnerFailed: process.env.VITEST_STEP_OUTCOME === "failure" });
  return {
    status: result.failed ? "failed" : "passed",
    markdown: formatVitestSummaryMarkdown(result),
    summary: `Vitest: ${result.numPassedTests}/${result.numTotalTests} passed.`,
    counts: { passed: result.numPassedTests, failed: result.numFailedTests, skipped: result.numPendingTests },
  };
}

function playwrightResult(data) {
  const result = summarizePlaywrightReport(data);
  return {
    status: result.failed ? "failed" : "passed",
    markdown: formatPlaywrightSummaryMarkdown(result),
    summary: `Playwright: ${result.expected} passed, ${result.unexpected} failed.`,
    counts: { passed: result.expected, failed: result.unexpected, skipped: result.skipped, flaky: result.flaky },
    diagnosticRunId: result.timings.runId,
    retainDiagnostics: result.failed || result.flaky > 0 || result.failures.length > 0,
    digests: result.failures.flatMap((failure) => (failure.digestPath ? [failure.digestPath] : [])),
  };
}

function readResult(reportPath, name, summarize) {
  let input;
  try {
    input = readJsonReport(reportPath);
  } catch (error) {
    const message = error.message;
    console.error(message);
    process.exitCode = 1;
    return { status: "failed", markdown: `## ${name}\n\n${message}\n`, summary: `${name} report unreadable.` };
  }
  if (input) return summarize(input.data);
  return {
    status: "missing-report",
    markdown: missingReportMarkdown(`## ${name}`, reportPath),
    summary: `${name} report missing.`,
  };
}

function playwrightArtifacts(reportPath, result) {
  if (process.env.GITHUB_OUTPUT) {
    const retain = result.retainDiagnostics ?? true;
    fs.appendFileSync(process.env.GITHUB_OUTPUT, `retain-diagnostics=${retain}\n`);
  }
  const index = reportFailureIndex(process.cwd(), result.diagnosticRunId);
  const primary = [...(result.digests ?? [])];
  if (index.failures.length) primary.push(path.relative(process.cwd(), index.indexPath));
  return [
    ...primary,
    { path: reportPath, role: primary.length ? "secondary" : "primary" },
    { path: "playwright-report", role: "secondary" },
    { path: "test-results", role: "secondary" },
  ];
}

function publishTestReports({ vitest, playwright, vitestPath, playwrightPath }) {
  const reports = [];
  if (vitest) {
    reports.push({ ...readResult(vitestPath, "Vitest", vitestResult), command: "vitest", artifacts: [vitestPath] });
  }
  if (playwright) {
    const result = readResult(playwrightPath, "Playwright", playwrightResult);
    reports.push({ ...result, command: "playwright", artifacts: playwrightArtifacts(playwrightPath, result) });
  }

  const command = reports.map((report) => report.command).join(" + ");
  // Put the report explaining the overall outcome first in run-history evidence.
  const priority = ["failed", "missing-report", "passed"];
  const byOutcome = reports.toSorted((a, b) => priority.indexOf(a.status) - priority.indexOf(b.status));
  // An incomplete input cannot contribute a reliable count to a combined total.
  let counts;
  if (reports.every((report) => report.counts)) {
    counts = {};
    for (const report of reports) {
      for (const [key, value] of Object.entries(report.counts)) counts[key] = (counts[key] ?? 0) + value;
    }
  }
  publishCiSummary({
    command: process.env.GITHUB_JOB ? `${command} (${process.env.GITHUB_JOB})` : command,
    status: byOutcome[0].status,
    counts,
    markdown: reports.map((report) => report.markdown).join("\n"),
    summary: reports
      .map((report) => (reports.length === 1 ? report.summary : `[${report.status}] ${report.summary}`))
      .join(" "),
    artifacts: byOutcome.flatMap((report) => report.artifacts),
  });
}

function printHelp() {
  console.log(`Usage: node scripts/ci-summarize.mjs [vitest|playwright] [reportPath]
  --vitest [path]      Summarize Vitest (default ${DEFAULT_VITEST_REPORT})
  --playwright [path]  Summarize Playwright (default ${DEFAULT_PLAYWRIGHT_REPORT})
  --all [vitestPath] [playwrightPath]  Record both reports in one run (defaults as above)
  --playwright-shards <paths...>  Compare all downloaded shards from one hosted job
  --help               Show this help`);
}

const REPORT_MODES = new Set(["vitest", "playwright"]);

function isReportPath(value) {
  return typeof value === "string" && !value.startsWith("-") && !REPORT_MODES.has(value);
}

/**
 * Parse the summary dispatcher without making the optional report path depend
 * on the order of flags. Positional paths after --all map to Vitest then
 * Playwright; explicit tool flags always win for their respective report.
 * A lone positional path without a mode is inferred from its filename
 * (playwright-containing paths summarize Playwright) for backward
 * compatibility with single-report invocations.
 */
function inferPositionalMode(reportPath) {
  return reportPath.toLowerCase().includes("playwright") ? "playwright" : "vitest";
}

export function parseSummaryArgs(args) {
  const selected = { all: false, vitest: false, playwright: false };
  const paths = { vitest: undefined, playwright: undefined };
  const positionalPaths = [];

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--all") {
      selected.all = true;
      continue;
    }

    const dashedMode = arg === "--vitest" || arg === "--playwright";
    const positionalMode = REPORT_MODES.has(arg);
    if (dashedMode || positionalMode) {
      const mode = arg === "--vitest" || arg === "vitest" ? "vitest" : "playwright";
      selected[mode] = true;
      const next = args[index + 1];
      if (isReportPath(next)) {
        paths[mode] = next;
        index += 1;
      }
      continue;
    }

    if (arg.startsWith("-")) throw new Error(`Unknown summary option: ${arg}`);
    positionalPaths.push(arg);
  }

  if (selected.all) {
    selected.vitest = true;
    selected.playwright = true;
  } else if (!selected.vitest && !selected.playwright && positionalPaths.length > 0) {
    // Infer the tool from a lone positional path instead of misrouting a
    // Playwright report through the Vitest summarizer.
    selected[inferPositionalMode(positionalPaths[0])] = true;
  } else if (!selected.vitest && !selected.playwright) {
    selected.vitest = true;
  }

  for (const mode of ["vitest", "playwright"]) {
    if (selected[mode] && paths[mode] === undefined && positionalPaths.length > 0) {
      paths[mode] = positionalPaths.shift();
    }
  }
  if (positionalPaths.length) throw new Error(`Unexpected report paths: ${positionalPaths.join(", ")}`);

  return {
    vitest: selected.vitest,
    playwright: selected.playwright,
    vitestPath: paths.vitest ?? DEFAULT_VITEST_REPORT,
    playwrightPath: paths.playwright ?? DEFAULT_PLAYWRIGHT_REPORT,
  };
}

function main() {
  const args = process.argv.slice(2);
  if (args.includes("--help") || args.includes("-h")) {
    printHelp();
    return;
  }
  if (args[0] === "--playwright-shards") {
    const paths = args.slice(1);
    const reports = paths.map((file) => {
      const read = readJsonReport(file);
      if (!read) throw new Error(`Missing or unreadable shard report: ${file}`);
      return read.data;
    });
    const markdown = formatPlaywrightShardTimings(reports);
    publishCiSummary({
      markdown,
      status: reports.some((report) => summarizePlaywrightReport(report).failed) ? "failed" : "passed",
      command: "playwright shard timing comparison",
      artifacts: paths,
      summary: "Compared complete Playwright shard timings from one hosted job.",
    });
    return;
  }
  publishTestReports(parseSummaryArgs(args));
}

defineScript(import.meta.url, () => main(), { artifacts: true });
