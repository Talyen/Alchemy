import fs from "node:fs";
import path from "node:path";
import { ensureRunId, writeCurrentRun } from "./lib/verification/current-run.mjs";
import { commandExposure, tailOutput, writeDiagnosticLog } from "./lib/compact-output.mjs";
import {
  diagnosticIdentity,
  failureDigestRelativePath,
  reportFailureIndex,
} from "./lib/verification/playwright-diagnostics.mjs";
import { runCommand } from "./lib/run-command.mjs";
import {
  collectPlaywrightTests,
  formatPlaywrightSummaryMarkdown,
  summarizePlaywrightReport,
  topSlowestTests,
} from "./lib/verification/playwright-summary.mjs";

import { defineScript } from "./lib/script-run.mjs";

function main(argv = process.argv.slice(2)) {
  const runId = ensureRunId("e2e-audit");
  console.log(`Run: ${runId}`);

  const reportsDir = path.join(process.cwd(), "reports");
  fs.mkdirSync(reportsDir, { recursive: true });

  // Markdown links inside reports/e2e-audit-report.md must be relative to that file.
  function linkFromReport(targetPath) {
    return path.relative(reportsDir, path.resolve(targetPath)).replaceAll("\\", "/");
  }

  // Run Playwright E2E tests with JSON reporter outputting to reports/e2e-results.json
  const verbose = argv.includes("--verbose");
  const reuseTimings = argv.includes("--reuse-timings");
  const auditCommand = `npm run test:e2e:audit${reuseTimings ? " -- --reuse-timings" : ""}`;
  const extraArgs = argv.filter((arg) => arg !== "--verbose" && arg !== "--reuse-timings");
  let result;
  let reportFailed;
  let diagnosticRunId = runId;
  const reportPath = path.join(reportsDir, "e2e-results.json");
  if (reuseTimings && extraArgs.length) throw new Error("--reuse-timings cannot be combined with Playwright arguments");
  const auditReportPath = path.join(reportsDir, "e2e-audit-report.md");
  fs.rmSync(auditReportPath, { force: true });
  if (reuseTimings) {
    const age = Date.now() - (fs.statSync(reportPath, { throwIfNoEntry: false })?.mtimeMs ?? -Infinity);
    if (age < 0 || age >= 60 * 60 * 1000) {
      const summary = "--reuse-timings requires an E2E report less than one hour old; no tests were executed.";
      writeCurrentRun({
        rootDir: process.cwd(),
        runId,
        status: "failed",
        command: auditCommand,
        artifacts: [{ path: reportPath, role: "secondary" }],
        summary,
      });
      throw new Error(summary);
    }
    console.log(`Reusing ${reportPath}; no tests executed.`);
    result = { status: 0, output: `Reused ${reportPath}`, elapsedMs: 0 };
  } else {
    console.log("Running Playwright test suite; a compact summary will be shown when it finishes...");
    // A failed launch must not pick up a report left by an earlier run.
    fs.rmSync(reportPath, { force: true });
    result = runCommand("npm", ["run", "test:e2e:timings", "--", ...extraArgs], {
      logPath: path.join(reportsDir, "runs", runId, "e2e-audit-command.log"),
    });
  }
  const commandOutput = result.output;
  const verboseOutput = verbose && commandOutput ? commandOutput : "";
  let exposedCommandOutput = verboseOutput;
  if (verboseOutput) process.stdout.write(commandOutput.endsWith("\n") ? commandOutput : `${commandOutput}\n`);
  if (result.status !== 0) {
    const logPath = result.logPath ?? writeDiagnosticLog(reportsDir, "e2e-audit-command", commandOutput);
    console.error(`Playwright exited with ${result.status ?? "unknown"}.`);
    const failureTail = tailOutput(commandOutput);
    exposedCommandOutput = verboseOutput ? `${verboseOutput}\n${failureTail}` : failureTail;
    console.error(failureTail);
    console.error(`Full command output: ${path.relative(process.cwd(), logPath)}`);
  }

  const e2eCommandExposure = commandExposure({
    key: reuseTimings ? "e2e-report-analysis" : "test:e2e:timings",
    label: reuseTimings ? "existing E2E report analysis" : "Playwright E2E timings",
    command: reuseTimings ? auditCommand : `npm run test:e2e:timings -- ${extraArgs.join(" ")}`.trim(),
    result,
    exposedOutput: exposedCommandOutput,
    budgetBytes: verbose ? null : undefined,
  });
  if (!fs.existsSync(reportPath)) {
    console.error("❌ Error: playwright json report was not generated at:", reportPath);
    writeCurrentRun({
      rootDir: process.cwd(),
      status: "failed",
      command: auditCommand,
      artifacts: ["reports/e2e-results.json"],
      commandExposures: [e2eCommandExposure],
      summary: "Playwright JSON report was not generated.",
    });
    return typeof result.status === "number" && result.status !== 0 ? result.status : 1;
  }

  console.log("\n📊 Processing test results and generating audit report...");

  try {
    const rawData = fs.readFileSync(reportPath, "utf-8");
    const data = JSON.parse(rawData);
    const summary = summarizePlaywrightReport(data);
    diagnosticRunId = summary.timings.runId ?? runId;
    reportFailed = summary.failed;
    if (reportFailed) console.error(formatPlaywrightSummaryMarkdown(summary));

    const { allTests, totalTests, passedTests, skippedTests, failedTests, flakyTests } = collectPlaywrightTests(data);

    // Sort tests by duration (slowest first)
    const slowestTests = topSlowestTests(allTests, 10);

    // Compile Markdown report
    const timestamp = new Date().toLocaleString();
    const mdReport = [
      `# E2E Test Audit Report`,
      ...(summary.runnerErrors.length
        ? ["\n## Runner errors", ...summary.runnerErrors.map((message) => `- ${message}`)]
        : []),
      `Generated on: **${timestamp}**`,
      `\n## Run Summary`,
      `| Metric | Count |`,
      `| :--- | :--- |`,
      `| **Total Tests Run** | ${totalTests} |`,
      `| **Passed** | ${passedTests} |`,
      `| **Failed** | ${failedTests.length} |`,
      `| **Flaky (passed on retry)** | ${flakyTests.length} |`,
      `| **Skipped** | ${skippedTests} |`,
      `| **Playwright wall time** | ${summary.timings.wallMs === null ? "unavailable" : `${(summary.timings.wallMs / 1000).toFixed(2)}s`} |`,
      `| **Summed test execution (including retries)** | ${(summary.timings.testMs / 1000).toFixed(2)}s |`,
      `| **Retry execution** | ${(summary.timings.retryMs / 1000).toFixed(2)}s |`,
    ];

    // 1. Failures Section
    if (failedTests.length > 0) {
      mdReport.push(`\n## ❌ Failed Tests (${failedTests.length})`);
      for (const test of failedTests.slice(0, 5)) {
        const identity = diagnosticIdentity({
          rootDir: process.cwd(),
          title: test.title,
          file: test.file,
          line: test.line,
          project: test.project,
        });
        const digestPath = failureDigestRelativePath(diagnosticRunId, identity.id);
        const diagnosticLine = fs.existsSync(path.resolve(digestPath))
          ? `- **Failure Diagnostics:** [${digestPath}](${linkFromReport(digestPath)})`
          : "- **Failure Diagnostics:** No bounded digest was produced for this test; use the error below.";
        mdReport.push(
          [
            `### 🛑 ${test.title}`,
            `- **File:** [${test.file}:${test.line}](${linkFromReport(test.file)}#L${test.line})`,
            `- **Duration:** ${(test.duration / 1000).toFixed(2)}s`,
            diagnosticLine,
            `\n\`\`\`text\n${test.errorMessage || "No explicit error message captured by Playwright."}\n\`\`\``,
          ].join("\n"),
        );
      }
      if (failedTests.length > 5)
        mdReport.push(`\n_…and ${failedTests.length - 5} more failures are in the JSON report._`);
    } else {
      mdReport.push(
        summary.failed
          ? "\n## Failed Tests\nThe run failed; inspect the runner errors or JSON report."
          : "\n## Failed Tests\nNo test failures in this run.",
      );
    }

    // 2. Flaky Section
    if (flakyTests.length > 0) {
      mdReport.push(`\n## ⚠️ Flaky Tests (${flakyTests.length})`);
      mdReport.push(
        `*These tests failed initially but passed after a retry. They represent potential timing or animation issues.*`,
      );
      for (const test of flakyTests.slice(0, 5)) {
        mdReport.push(
          [
            `### 🟨 ${test.title}`,
            `- **File:** [${test.file}:${test.line}](${linkFromReport(test.file)}#L${test.line})`,
            `- **Total Duration (including retries):** ${(test.duration / 1000).toFixed(2)}s`,
            `- **Retries:** ${test.retries}`,
            `\n**First Run Error Message:**`,
            `\`\`\`text\n${test.errorMessage || "No explicit error message captured."}\n\`\`\``,
          ].join("\n"),
        );
      }
      if (flakyTests.length > 5)
        mdReport.push(`\n_…and ${flakyTests.length - 5} more flaky tests are in the JSON report._`);
    }

    // 3. Slowest Tests Section
    mdReport.push(`\n## ⏱️ Top 10 Slowest Tests`);
    mdReport.push(`| Test Case | File | Duration | Status |`, `| :--- | :--- | :--- | :--- |`);
    for (const test of slowestTests) {
      const fileLink = `[${path.basename(test.file)}:${test.line}](${linkFromReport(test.file)}#L${test.line})`;
      const statusIcon = test.status === "expected" ? "🟢" : test.status === "unexpected" ? "🔴" : "🟨";
      mdReport.push(
        `| ${test.title} | ${fileLink} | ${(test.duration / 1000).toFixed(2)}s | ${statusIcon} ${test.status} |`,
      );
    }

    mdReport.push(`\nE2E conventions and next-step guidance: [tests/e2e/README.md](../tests/e2e/README.md).`);

    fs.writeFileSync(auditReportPath, mdReport.join("\n"), "utf-8");
    console.log(`\n🎉 Audit report generated successfully at:`);
    console.log(`👉 ${path.relative(process.cwd(), auditReportPath)}\n`);
  } catch (err) {
    console.error("❌ Failed to process playwright JSON and generate audit report:", err);
    // A green run with an unreadable/corrupt report must not exit 0 silently.
    reportFailed = true;
    fs.writeFileSync(auditReportPath, `# E2E audit failed\n\nReport processing failed: ${String(err)}\n`);
  }

  const failed = result.status !== 0 || reportFailed;
  const failureIndex = reportFailureIndex(process.cwd(), diagnosticRunId);
  writeCurrentRun({
    rootDir: process.cwd(),
    status: failed ? "failed" : "passed",
    command: auditCommand,
    artifacts: [
      { path: "reports/e2e-audit-report.md", role: "primary" },
      ...(failureIndex.failures.length > 0
        ? [
            { path: path.relative(process.cwd(), failureIndex.indexPath), role: "primary" },
            ...failureIndex.failures.slice(0, 5).map((failure) => ({ path: failure.digestPath, role: "primary" })),
          ]
        : []),
      { path: "reports/e2e-results.json", role: "secondary" },
      { path: "playwright-report", role: "secondary" },
      { path: "test-results", role: "secondary" },
    ],
    commandExposures: [e2eCommandExposure],
    summary: failed
      ? "E2E audit failed; inspect the first failure digest."
      : reuseTimings
        ? "Existing E2E report analyzed; no tests executed."
        : "E2E audit completed.",
  });

  // Exit with the code returned by Playwright to preserve CI pipelines
  return failed ? result.status || 1 : 0;
}

defineScript(import.meta.url, () => main(), { artifacts: true });
