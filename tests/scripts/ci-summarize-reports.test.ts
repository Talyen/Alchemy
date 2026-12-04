import { temporaryDirectories, playwrightSuite, runNode } from "../helpers/script-fixtures";
import { createCleanup } from "@/lib/cleanup";
import { describe, expect, it, vi } from "vitest";
import { formatVitestSummaryMarkdown, summarizeVitestReport } from "../../scripts/lib/verification/vitest-summary.mjs";
import { parseSummaryArgs } from "../../scripts/ci-summarize.mjs";
import {
  collectPlaywrightTests,
  formatPlaywrightShardTimings,
  summarizePlaywrightTimings,
  formatPlaywrightSummaryMarkdown,
  summarizePlaywrightReport,
} from "../../scripts/lib/verification/playwright-summary.mjs";
import { createRunId, ensureRunId, writeCurrentRun } from "../../scripts/lib/verification/current-run.mjs";
import {
  buildFailureDiagnostic,
  MAX_DIAGNOSTIC_BYTES,
  writeFailureDiagnostic,
} from "../../scripts/lib/verification/playwright-diagnostics.mjs";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { formatRecentRun, parseShowRunsArgs, readRecentRuns } from "../../scripts/show-runs.mjs";
import PlaywrightRunReporter from "../../scripts/lib/verification/playwright-run-reporter.mjs";

const temporaryRoot = temporaryDirectories();

describe("ci-summarize (vitest)", () => {
  it("rejects structurally invalid reports while allowing a valid empty run", () => {
    for (const report of [null, {}, { testResults: {} }]) {
      const summary = summarizeVitestReport(report);
      expect(summary.failed).toBe(true);
      expect(formatVitestSummaryMarkdown(summary)).toContain("Invalid Vitest report");
    }
    expect(summarizeVitestReport({ success: true, testResults: [] }).failed).toBe(false);
  });
  it("reports failed suites and unsuccessful runs even when no assertions fail", () => {
    const summary = summarizeVitestReport({
      success: false,
      numFailedTests: 0,
      numFailedTestSuites: 1,
      testResults: [
        { name: "tests/import.test.ts", status: "failed", message: "Cannot import module", assertionResults: [] },
      ],
    });
    expect(summary.failed).toBe(true);
    expect(formatVitestSummaryMarkdown(summary)).toContain("Cannot import module");
    expect(summarizeVitestReport({ success: false, testResults: [] }).failed).toBe(true);
  });
  it("resolves defaults and positional paths for single and combined modes", () => {
    expect(parseSummaryArgs(["--vitest"])).toMatchObject({
      vitest: true,
      playwright: false,
      vitestPath: "reports/vitest-timings.json",
    });
    expect(parseSummaryArgs(["playwright", "reports/custom-playwright.json"])).toMatchObject({
      vitest: false,
      playwright: true,
      playwrightPath: "reports/custom-playwright.json",
    });
    expect(parseSummaryArgs(["--all", "reports/custom-vitest.json", "reports/custom-playwright.json"])).toEqual({
      vitest: true,
      playwright: true,
      vitestPath: "reports/custom-vitest.json",
      playwrightPath: "reports/custom-playwright.json",
    });
  });

  it("extracts failed assertions and formats a short markdown digest", () => {
    const summary = summarizeVitestReport({
      numTotalTests: 3,
      numPassedTests: 2,
      numFailedTests: 1,
      numPendingTests: 0,
      testResults: [
        {
          name: "tests/architecture/oxlint-policies.test.ts",
          assertionResults: [
            {
              fullName: "Oxlint policies > meta screen files lint clean",
              status: "failed",
              failureMessages: ["\n\u001b[31mError: Test timed out in 5000ms.\u001b[0m\n    at ..."],
            },
            { fullName: "ok", status: "passed", failureMessages: [] },
          ],
        },
      ],
    });

    expect(summary.numFailedTests).toBe(1);
    expect(summary.failures).toHaveLength(1);
    expect(summary.failures[0]?.title).toContain("meta screen files");
    expect(summary.failures[0]?.message).toContain("Test timed out");

    const md = formatVitestSummaryMarkdown(summary);
    expect(md).toContain("## Vitest");
    expect(md).toContain("Failed: 1");
    expect(md).toContain("oxlint-policies.test.ts");
    expect(md).toContain("routes:");
  });
});

it("publishes both CI reports under one run ID even when one is failed, missing or unreadable", () => {
  const cwd = temporaryRoot("combined-ci-");
  const report = (name: string) => path.join(cwd, name);
  const env = {
    ...process.env,
    ALCHEMY_RUN_ID: "combined",
    GITHUB_JOB: "checks",
    GITHUB_STEP_SUMMARY: report("summary.md"),
    GITHUB_OUTPUT: report("output"),
  };
  const summarize = () =>
    runNode([path.resolve("scripts/ci-summarize.mjs"), "--all", "unit.json", "browser.json"], { cwd, env });
  const current = () => JSON.parse(fs.readFileSync(report("reports/current-run.json"), "utf8"));

  fs.writeFileSync(
    report("unit.json"),
    JSON.stringify({ testResults: [], success: false, numFailedTests: 1, numTotalTests: 1 }),
  );
  fs.writeFileSync(
    report("browser.json"),
    JSON.stringify({
      suites: [playwrightSuite({ title: "retry" }, [{ status: "flaky" }])],
      stats: { expected: 2 },
    }),
  );
  expect(summarize().status).toBe(0);
  const combined = current();
  expect(combined).toMatchObject({
    runId: "combined",
    command: "vitest + playwright (checks)",
    status: "failed",
    counts: { passed: 2, failed: 1, flaky: 1 },
  });
  expect(fs.readFileSync(report("output"), "utf8")).toBe("retain-diagnostics=true\n");
  expect(
    combined.artifacts
      .filter((item: { role: string }) => item.role === "primary")
      .map((item: { path: string }) => item.path),
  ).toEqual(["unit.json", "browser.json"]);
  expect(JSON.parse(fs.readFileSync(report("reports/runs/combined/run.json"), "utf8"))).toEqual(combined);
  const markdown = fs.readFileSync(report("summary.md"), "utf8");
  expect(markdown).toContain("## Vitest");
  expect(markdown).toContain("## Playwright");
  expect(markdown.match(/_Run: `combined`/gu)).toHaveLength(1);

  fs.unlinkSync(report("unit.json"));
  expect(summarize().status).toBe(0);
  expect(current()).toMatchObject({ status: "missing-report", counts: null });
  fs.writeFileSync(report("browser.json"), "{");
  const invalid = summarize();
  expect(invalid.status).toBe(1);
  expect(invalid.stderr).toContain("Invalid JSON in report");
  expect(current()).toMatchObject({ status: "failed", counts: null });
  expect(current().artifacts[0]).toMatchObject({ path: "browser.json", role: "primary" });
  expect(fs.readFileSync(report("output"), "utf8").trim().split("\n").at(-1)).toBe("retain-diagnostics=true");
});

describe("ci-summarize (playwright)", () => {
  it("retains diagnostics for failures, retries and malformed stats, but not clean runs", () => {
    const directory = temporaryRoot("alchemy-ci-retention-");
    const script = path.resolve("scripts/ci-summarize.mjs");
    for (const stats of [{ expected: -1 }, []]) {
      const summary = summarizePlaywrightReport({ suites: [], stats });
      expect(summary.failed).toBe(true);
      expect(formatPlaywrightSummaryMarkdown(summary)).toContain("Invalid Playwright report");
    }
    for (const [stats, retain, status] of [
      [{ expected: 1, unexpected: 0, flaky: 0, skipped: 0 }, false, "passed"],
      [{ unexpected: 1 }, true, "failed"],
      [{ flaky: 1 }, true, "passed"],
      [{ unexpected: "broken" }, true, "failed"],
    ] as const) {
      const output = path.join(directory, "github-output");
      fs.writeFileSync(output, "");
      fs.writeFileSync(
        path.join(directory, "report.json"),
        JSON.stringify({
          suites: [],
          stats,
        }),
      );
      execFileSync(process.execPath, [script, "--playwright", "report.json"], {
        cwd: directory,
        env: { ...process.env, GITHUB_OUTPUT: output, GITHUB_STEP_SUMMARY: path.join(directory, "summary") },
        stdio: "pipe",
      });
      expect(fs.readFileSync(output, "utf8")).toBe(`retain-diagnostics=${retain}\n`);
      expect(JSON.parse(fs.readFileSync(path.join(directory, "reports/current-run.json"), "utf8")).status).toBe(status);
    }
  });
  it("reports setup errors independently of test failures", () => {
    const summary = summarizePlaywrightReport({
      suites: [],
      stats: { unexpected: 0 },
      errors: [{ message: "globalSetup failed" }],
    });
    expect(summary.failed).toBe(true);
    expect(formatPlaywrightSummaryMarkdown(summary)).toContain("globalSetup failed");
  });
  it("prints a self-identifying final summary", () => {
    const priorRunId = process.env.ALCHEMY_RUN_ID;
    process.env.ALCHEMY_RUN_ID = "playwright-reporter-run";
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    using _scopeCleanup = createCleanup(() => {
      log.mockRestore();
      if (priorRunId === undefined) delete process.env.ALCHEMY_RUN_ID;
      else process.env.ALCHEMY_RUN_ID = priorRunId;
    });

    const reporter = new PlaywrightRunReporter();
    reporter.onBegin(
      {},
      {
        allTests: () =>
          (["expected", "unexpected", "flaky", "skipped"] as const).map((outcome) => ({ outcome: () => outcome })),
      },
    );
    reporter.onEnd();
    expect(log).toHaveBeenCalledWith("Playwright run: playwright-reporter-run");
    expect(log).toHaveBeenCalledWith(
      "playwright — 1 passed, 1 failed, 1 flaky, 1 skipped (run playwright-reporter-run)",
    );
  });

  it("keeps each project's failure message attached to its own test", () => {
    const report = {
      suites: [
        playwrightSuite({ title: "loads save" }, [
          {
            status: "unexpected",
            projectName: "chromium",
            results: [{ errors: [{ message: "\n\u001b[31mChromium failure\u001b[0m\nstack" }] }],
          },
          {
            status: "flaky",
            projectName: "firefox",
            results: [{ errors: [{ message: "Firefox retry\nstack" }] }, { errors: [] }],
          },
          { status: "unexpected", projectName: "webkit", results: [] },
        ]),
      ],
    };

    const summary = summarizePlaywrightReport(report);
    const model = collectPlaywrightTests(report);

    expect(summary.failures.map((failure) => failure.message)).toEqual(["Chromium failure", "Firefox retry", ""]);
    expect(model.allTests.map((test) => test.errorMessage)).toEqual(summary.failures.map((failure) => failure.message));
    expect(model.flakyTests[0]).toMatchObject({ project: "firefox", retries: 1 });
    const markdown = formatPlaywrightSummaryMarkdown(summary);
    expect(markdown).toContain("Chromium failure");
    expect(markdown).toContain("Firefox retry");
    expect(markdown).toContain("(flaky)");
  });

  it("walks nested suites in report order and ignores malformed entries", () => {
    const report = {
      suites: [
        null,
        42,
        {
          specs: [null, {}, { title: "parent", tests: [null, false, { status: "unexpected" }] }],
          suites: [
            playwrightSuite({ title: "child" }, [
              { status: "flaky" },
              { status: "expected" },
              { status: "skipped" },
              {},
            ]),
          ],
        },
      ],
    };

    expect(summarizePlaywrightReport(report)).toMatchObject({
      failed: true,
      runnerErrors: ["Invalid Playwright report: 1 test has an unknown outcome"],
      total: 5,
      expected: 1,
      unexpected: 1,
      flaky: 1,
      skipped: 1,
      failures: [
        { title: "parent", message: "" },
        { title: "child", message: "" },
      ],
    });
    expect(collectPlaywrightTests(report)).toMatchObject({
      totalTests: 5,
      passedTests: 2,
      skippedTests: 1,
      allTests: [
        { title: "parent" },
        { title: "child" },
        { title: "child" },
        { title: "child" },
        { title: "child", status: "unknown" },
      ],
    });
  });

  it("caps failure details while retaining the total count", () => {
    const suites = Array.from({ length: 4 }, (_, index) =>
      playwrightSuite({ title: `failure ${index}`, file: `tests/failure-${index}.spec.ts` }, [
        { status: "unexpected", results: [{ errors: [{ message: "TimeoutError: click\nstack" }] }] },
      ]),
    );
    const summary = summarizePlaywrightReport(
      { stats: { expected: 0, unexpected: 4, flaky: 0, skipped: 0 }, suites },
      { maxFailures: 2 },
    );

    expect(summary.unexpected).toBe(4);
    expect(summary.failures).toHaveLength(2);
    expect(formatPlaywrightSummaryMarkdown(summary)).toContain("and 2 more");
    expect(summarizePlaywrightReport({ suites }, { maxFailures: 0 })).toMatchObject({
      failed: true,
      unexpected: 4,
      failures: [],
    });
  });

  it("does not advertise a missing fixture diagnostic", () => {
    const root = temporaryRoot("pw-summary-no-digest-");
    const summary = summarizePlaywrightReport(
      {
        stats: { expected: 0, unexpected: 1, flaky: 0, skipped: 0 },
        suites: [
          playwrightSuite(
            { title: "raw animation canary", file: "tests/e2e/specs/draw-discard-animations.spec.ts", line: 10 },
            [{ status: "unexpected", projectName: "chromium", results: [{ errors: [] }] }],
          ),
        ],
      },
      { rootDir: root, runId: "no-digest-run" },
    );

    expect(summary.failures[0]?.digestPath).toBeNull();
    expect(formatPlaywrightSummaryMarkdown(summary)).not.toContain("Diagnostic:");
  });
});

describe("current-run pointer", () => {
  it("writes a compact machine-readable and markdown pointer", () => {
    const root = temporaryRoot("current-run-");
    const paths = writeCurrentRun({
      rootDir: root,
      runId: "verify-fixture-run",
      commit: "abc123",
      status: "failed",
      command: "vitest",
      artifacts: [
        { path: "reports/summary.md", role: "primary" },
        { path: "reports/raw", role: "secondary" },
      ],
      summary: "First failure is in the save route.",
      counts: { passed: 2, failed: 1 },
    });
    const json = JSON.parse(fs.readFileSync(paths.jsonPath, "utf8"));
    const markdown = fs.readFileSync(paths.markdownPath, "utf8");

    expect(json).toMatchObject({
      commit: "abc123",
      runId: "verify-fixture-run",
      status: "failed",
      command: "vitest",
      artifacts: [
        { path: "reports/summary.md", role: "primary", existsAtWrite: false },
        { path: "reports/raw", role: "secondary", existsAtWrite: false },
      ],
    });
    expect(json.dirtyPaths).toEqual([]);
    expect(json.dirtyPathCount).toBeNull();
    expect(markdown).toContain("Dirty paths at generation: unavailable");
    expect(json.counts).toEqual({ passed: 2, failed: 1 });
    expect(fs.existsSync(paths.runJsonPath)).toBe(true);
    expect(fs.readFileSync(paths.runJsonPath, "utf8")).toBe(fs.readFileSync(paths.jsonPath, "utf8"));
    expect(markdown).toContain("Run: `verify-fixture-run`");
    expect(markdown).toContain("## Primary evidence");
    expect(markdown).toContain("## Secondary drill-down");
    expect(markdown).toContain("missing when pointer was written");
    expect(markdown).toContain("First failure is in the save route.");
  });

  it("reports the full changed-path count even when the list is truncated", () => {
    const root = temporaryRoot("current-run-git-");
    execFileSync("git", ["init", "-q", root]);
    fs.appendFileSync(path.join(root, ".git/info/exclude"), "\n/reports/\n");
    const record = { rootDir: root, command: "fixture", status: "passed", runId: "source-count" };
    const { jsonPath, markdownPath } = writeCurrentRun(record);
    expect(JSON.parse(fs.readFileSync(jsonPath, "utf8"))).toMatchObject({
      dirtyPathCount: 0,
      dirtyPaths: [],
      omittedDirtyPaths: 0,
    });
    expect(fs.readFileSync(markdownPath, "utf8")).toContain("Dirty paths at generation: 0");
    for (let i = 0; i < 23; i++) fs.writeFileSync(path.join(root, `file-${i}.txt`), "");
    writeCurrentRun(record);
    const updated = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
    expect(updated).toMatchObject({ dirtyPathCount: 23, omittedDirtyPaths: 3 });
    expect(updated.dirtyPaths).toHaveLength(20);
    expect(fs.readFileSync(markdownPath, "utf8")).toContain("Dirty paths at generation: 23");
  });

  it("creates deterministic IDs, reuses supplied IDs, and shows recent evidence state", () => {
    expect(createRunId("Verify Changed", { now: new Date("2026-08-24T15:47:49Z"), pid: 42, suffix: "abc123" })).toBe(
      "verify-changed-20260824t154749z-42-abc123",
    );
    const env: NodeJS.ProcessEnv = { ALCHEMY_RUN_ID: "Chosen Run" };
    expect(ensureRunId("ignored", env)).toBe("chosen-run");
    const generatedEnv: NodeJS.ProcessEnv = {};
    expect(ensureRunId("verify", generatedEnv)).toMatch(/^verify-\d{8}t\d{6}z-\d+-[a-z0-9]+$/u);
    expect(generatedEnv.ALCHEMY_RUN_ID).toMatch(/^verify-\d{8}t\d{6}z-\d+-[a-z0-9]+$/u);

    const root = temporaryRoot("run-history-");
    const evidence = path.join(root, "reports/evidence.md");
    fs.mkdirSync(path.dirname(evidence), { recursive: true });
    fs.writeFileSync(evidence, "failure");
    const detail = path.join(root, "reports/detail.md");
    fs.writeFileSync(detail, "details");
    writeCurrentRun({
      rootDir: root,
      runId: "older-run",
      status: "failed",
      command: "vitest",
      artifacts: [evidence, detail],
      summary: "save test failed",
    });
    writeCurrentRun({
      rootDir: root,
      runId: "newer-run",
      status: "passed",
      command: "verify",
      summary: "all steps passed",
    });

    expect(parseShowRunsArgs(["--last", "1", "--status", "failed"])).toEqual({ last: 1, status: "failed" });
    expect(() => parseShowRunsArgs(["--status"])).toThrow("--status requires a value");
    const failed = readRecentRuns(root, { last: 1, status: "failed" });
    expect(failed).toHaveLength(1);
    expect(formatRecentRun(root, failed[0] ?? {})).toContain("evidence available");
    expect(formatRecentRun(root, failed[0] ?? {})).toContain("reports/evidence.md");
    fs.unlinkSync(evidence);
    expect(formatRecentRun(root, failed[0] ?? {})).toContain("1/2 primary files available; reports/detail.md");
    fs.unlinkSync(detail);
    expect(formatRecentRun(root, failed[0] ?? {})).toContain("evidence pruned/missing");
    expect(formatRecentRun(root, failed[0] ?? {})).toContain("reports/evidence.md");
  });

  it("keeps generated local and GitHub evidence IDs distinct and stable when labels are long", () => {
    const now = new Date("2026-08-24T15:47:49Z");
    const label = "long-verification-label-".repeat(4);
    const localA = createRunId(label, { now, pid: 42, suffix: "aaaaaa" });
    const localB = createRunId(label, { now, pid: 42, suffix: "bbbbbb" });
    expect(localA).not.toBe(localB);
    expect(localA).toContain("aaaaaa");
    expect(localA.length).toBeLessThanOrEqual(48);

    const shared = { GITHUB_RUN_ID: "123456789", GITHUB_RUN_ATTEMPT: "1" };
    const envA = { ...shared, GITHUB_JOB: "long-job-name-".repeat(5) + "a" };
    const envB = { ...shared, GITHUB_JOB: "long-job-name-".repeat(5) + "b" };
    const githubA = ensureRunId("ignored", envA);
    expect(githubA).not.toBe(ensureRunId("ignored", envB));
    expect(githubA.length).toBeLessThanOrEqual(48);
    expect(ensureRunId("ignored", envA)).toBe(githubA);
  });
});

describe("Playwright failure diagnostics", () => {
  it.each([
    ["ci-summarize.mjs", "--playwright", "reports/e2e-results.json"],
    ["analyze-e2e.mjs", "--reuse-timings"],
  ])("%s links a saved report to the original diagnostics under a fresh analysis run", (script, ...args) => {
    const root = temporaryRoot("pw-saved-report-");
    const file = "tests/e2e/resume.spec.ts";
    const title = "resumes the run";
    const sourceRun = "original-tests";
    const analysisRun = "report-analysis";
    const diagnostic = buildFailureDiagnostic({
      rootDir: root,
      runId: sourceRun,
      file,
      title,
      line: 9,
      project: "chromium",
      status: "failed",
      duration: 10,
    });
    const { digestPath, recordPath } = writeFailureDiagnostic(root, diagnostic);
    // A downloaded index and digest can be read without the worker's intermediate records.
    fs.unlinkSync(recordPath);
    const indexPath = path.join(path.dirname(digestPath), "index.json");
    const originalIndex = fs.readFileSync(indexPath, "utf8");
    const relativeDigest = path.relative(root, digestPath).split(path.sep).join("/");
    fs.mkdirSync(path.join(root, "reports"));
    fs.writeFileSync(
      path.join(root, "reports/e2e-results.json"),
      JSON.stringify({
        config: { metadata: { runId: sourceRun } },
        suites: [playwrightSuite({ file, title, line: 9 }, [{ projectName: "chromium", status: "unexpected" }])],
      }),
    );
    const result = runNode([path.resolve("scripts", script), ...args], {
      cwd: root,
      env: { ...process.env, ALCHEMY_RUN_ID: analysisRun, GITHUB_STEP_SUMMARY: "", GITHUB_OUTPUT: "" },
    });
    const audit = script === "analyze-e2e.mjs";
    expect(result.status, result.stderr).toBe(audit ? 1 : 0);
    const markdown = audit ? fs.readFileSync(path.join(root, "reports/e2e-audit-report.md"), "utf8") : result.stdout;
    expect(markdown).toContain(relativeDigest);
    const receipt = JSON.parse(fs.readFileSync(path.join(root, "reports/current-run.json"), "utf8"));
    expect(receipt).toMatchObject({ runId: analysisRun, status: "failed" });
    expect(receipt.artifacts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: relativeDigest, role: "primary" }),
        expect.objectContaining({
          path: path.posix.join(path.posix.dirname(relativeDigest), "index.json"),
          role: "primary",
        }),
      ]),
    );
    expect(fs.readFileSync(indexPath, "utf8")).toBe(originalIndex);
  });

  it("keeps suite-qualified failures distinct and links each JSON result to its exact digest", () => {
    const root = temporaryRoot("pw-suite-identity-");
    const runId = "qualified-test-run";
    const file = "tests/e2e/specs/repeated.spec.ts";
    const suites = ["Campaign", "Labyrinth"].map((suite) => ({
      title: suite,
      specs: [
        {
          title: "resumes",
          file: "repeated.spec.ts",
          line: 9,
          tests: [{ status: "unexpected", projectName: "chromium" }],
        },
      ],
    }));
    const digests = suites.map(
      (suite) =>
        writeFailureDiagnostic(
          root,
          buildFailureDiagnostic({
            rootDir: root,
            runId,
            title: `${suite.title} > resumes`,
            file,
            line: 9,
            project: "chromium",
            status: "failed",
            duration: 10,
          }),
        ).digestPath,
    );
    for (const repository of ["/home/runner/work/Alchemy/Alchemy", "C:\\work\\Alchemy"]) {
      const summary = summarizePlaywrightReport(
        {
          config: { configFile: `${repository}/playwright.config.ts`, rootDir: `${repository}/tests/e2e/specs` },
          suites: [{ title: "repeated.spec.ts", suites }],
        },
        { rootDir: root, runId },
      );
      expect(summary.failures.map((failure) => failure.title)).toEqual(["Campaign > resumes", "Labyrinth > resumes"]);
      expect(summary.failures.map((failure) => path.resolve(root, failure.digestPath!))).toEqual(digests);
      expect(summary.failures.map((failure) => failure.file)).toEqual([file, file]);
    }
    expect(new Set(digests).size).toBe(2);
  });

  it("bounds warning floods and accessibility output", () => {
    const diagnostic = buildFailureDiagnostic({
      runId: "playwright-context-run",
      rootDir: process.cwd(),
      title: "fails with a warning flood",
      file: "tests/example.spec.ts",
      line: 17,
      project: "chromium",
      status: "failed",
      duration: 123,
      url: "http://127.0.0.1:4173",
      errorMessage: "TimeoutError: expected button to be visible",
      logs: Array.from({ length: 200 }, (_, index) => `${index} ${"warning ".repeat(300)}`),
      accessibilitySnapshot: '- main "Alchemy":\n' + '  - button "Play"\n'.repeat(20_000),
    });

    expect(Buffer.byteLength(diagnostic.markdown, "utf8")).toBeLessThanOrEqual(MAX_DIAGNOSTIC_BYTES);
    expect(diagnostic.omittedLogs).toBeGreaterThan(0);
    expect(diagnostic.omittedContextBytes).toBeGreaterThan(0);
    expect(diagnostic.contextKind).toBe("accessibility");
    expect(diagnostic.markdown).toContain("Accessibility snapshot");
    expect(diagnostic.markdown).toContain("Run: playwright-context-run");
    expect(diagnostic.markdown).toContain("entries omitted");
  });

  it("uses bounded HTML only when accessibility capture is unavailable", () => {
    const diagnostic = buildFailureDiagnostic({
      runId: "playwright-fallback-run",
      title: "page closed",
      file: "tests/example.spec.ts",
      status: "failed",
      duration: 10,
      logs: ["Accessibility snapshot unavailable"],
      htmlFallback: "<main>fallback</main>",
    });

    expect(diagnostic.contextKind).toBe("html-fallback");
    expect(diagnostic.markdown).toContain("## HTML fallback");
    expect(diagnostic.markdown).toContain("<main>fallback</main>");
  });

  it("writes an exact digest and failure index", () => {
    const root = temporaryRoot("pw-diagnostic-");
    const diagnostic = buildFailureDiagnostic({
      runId: "playwright-write-run",
      rootDir: root,
      title: "writes a digest",
      file: "tests/example.spec.ts",
      line: 9,
      project: "chromium",
      status: "failed",
      duration: 20,
      logs: [],
      accessibilitySnapshot: '- main:\n  - button "Retry"',
    });
    const result = writeFailureDiagnostic(root, diagnostic);
    const index = JSON.parse(
      fs.readFileSync(path.join(root, "test-results/failures/playwright-write-run/index.json"), "utf8"),
    );
    expect(fs.existsSync(result.digestPath)).toBe(true);
    expect(index).toMatchObject({
      runId: "playwright-write-run",
      failures: [{ id: diagnostic.identity.id, runId: "playwright-write-run" }],
    });

    const sameTitle = buildFailureDiagnostic({
      runId: "playwright-write-run",
      rootDir: root,
      title: "writes a digest",
      file: "tests/another.spec.ts",
      line: 9,
      project: "chromium",
      status: "failed",
      duration: 20,
    });
    const otherResult = writeFailureDiagnostic(root, sameTitle);
    expect(otherResult.digestPath).not.toBe(result.digestPath);
    expect(fs.readFileSync(result.digestPath, "utf8")).toBe(diagnostic.markdown);
    expect(fs.readFileSync(otherResult.digestPath, "utf8")).toBe(sameTitle.markdown);

    const second = buildFailureDiagnostic({
      runId: "playwright-second-run",
      title: "writes a digest",
      file: "tests/example.spec.ts",
      line: 9,
      project: "chromium",
      status: "failed",
      duration: 20,
      logs: [],
      accessibilitySnapshot: '- main:\n  - button "Retry"',
    });
    const secondResult = writeFailureDiagnostic(root, second);
    expect(second.identity.id).toBe(diagnostic.identity.id);
    expect(secondResult.digestPath).not.toBe(result.digestPath);
    expect(fs.existsSync(result.digestPath)).toBe(true);
  });
});

describe("Playwright efficiency reporting", () => {
  const shardReport = (current: number, duration: number) => ({
    config: {
      metadata: {
        commit: "same-commit",
        workflowRun: "42",
        attempt: "1",
        job: "nightly-web",
        runId: `run-${current}`,
        setupStartedAt: "2026-10-10T12:00:00Z",
      },
      shard: { current, total: 2 },
    },
    stats: { startTime: "2026-10-10T12:00:20Z", duration },
    suites: [
      playwrightSuite({ title: "recovers" }, [
        {
          status: "flaky",
          results: [
            { duration: 4000, retry: 0 },
            { duration: 1000, retry: 1 },
          ],
        },
      ]),
    ],
  });

  it("keeps elapsed, parallel execution, retry and pre-run setup costs distinct", () => {
    const report = shardReport(1, 3000);
    expect(summarizePlaywrightTimings(report)).toMatchObject({
      wallMs: 3000,
      testMs: 5000,
      retryMs: 1000,
      setupMs: 20000,
      runId: "run-1",
      commit: "same-commit",
      shard: { current: 1, total: 2 },
    });
    const markdown = formatPlaywrightSummaryMarkdown(summarizePlaywrightReport(report));
    expect(markdown).toContain("Playwright wall time: 3.00s");
    expect(markdown).toContain("Summed test execution (including retries): 5.00s");
    expect(markdown).toContain("Retry execution: 1.00s");
    expect(markdown).toContain("Pre-Playwright setup: 20.00s");
    expect(summarizePlaywrightTimings({ suites: [] })).toMatchObject({ wallMs: null, setupMs: null, testMs: 0 });
    expect(formatPlaywrightShardTimings([report, shardReport(2, 6000)])).toContain(
      "wall-time spread (slowest minus fastest): 3.00s",
    );
  });

  it("refuses missing, duplicate or unrelated shards instead of producing misleading comparisons", () => {
    const first = shardReport(1, 3000);
    const second = shardReport(2, 6000);
    expect(() => formatPlaywrightShardTimings([first])).toThrow("every shard exactly once");
    expect(() => formatPlaywrightShardTimings([first, first])).toThrow("every shard exactly once");
    for (const key of ["commit", "workflowRun", "attempt", "job"] as const) {
      const unrelated = structuredClone(second);
      unrelated.config.metadata[key] = "unrelated";
      expect(() => formatPlaywrightShardTimings([first, unrelated])).toThrow("same commit");
    }
    expect(() => formatPlaywrightShardTimings([{}, {}])).toThrow("same commit");
  });
});
