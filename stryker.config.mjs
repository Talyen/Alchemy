/**
 * Battle mutation policy
 * ----------------------
 * Scope is the damage-calculation core and its base and multiplier stages (the mutation job's stated
 * purpose), scored against the break threshold below. Mutating all of
 * src/lib/battle yields ~8.5k mutants, which cannot complete inside the
 * job cap; the vitest runner keeps per-mutant cost proportional via
 * per-test coverage selection instead of re-running the whole battle suite
 * for every mutant. Sunday's nightly (or a dispatch with run_mutation) runs one
 * job per target using this list, so each target must independently meet the
 * break threshold. Expand the scope only with throughput to stay inside the job timeout.
 */
/** @type {import("@stryker-mutator/core").PartialStrykerOptions} */
export default {
  packageManager: "npm",
  testRunner: "vitest",
  coverageAnalysis: "perTest",
  mutate: [
    "src/lib/battle/damage-calc.ts",
    "src/lib/battle/player-damage-base.ts",
    "src/lib/battle/player-damage-multipliers.ts",
  ],
  reporters: ["html", "clear-text", "json"],
  htmlReporter: { fileName: "reports/mutation/index.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  thresholds: { high: 80, low: 50, break: 50 },
  timeoutMS: 20_000,
  // Cold CI runners need several minutes for the initial full-suite run;
  // the 5-minute default timed out there while local runs take ~2 minutes.
  dryRunTimeoutMinutes: 15,
  concurrency: 4,
  disableTypeChecks: true,
  // TypeScript 7 has no JavaScript compiler API. Vitest transforms the sandbox
  // sources; this self-contained tsconfig has no external extends/references to rewrite.
  tsconfigFile: "",
  ignoreStatic: true,
  // Static source-text assertions (tests/architecture) read file contents, so
  // they assert against Stryker's instrumented sandbox copies instead of real
  // behavior. They provide no mutant-killing coverage and always fail there,
  // so keep them out of the sandbox; CI still runs them normally.
  // Also exclude agent metadata directories/symlinks (.claude/skills is a
  // directory symlink that causes EISDIR when Stryker copies sandbox files).
  ignorePatterns: [
    "dist",
    "coverage",
    "reports",
    "test-results",
    "playwright-report",
    "tests/architecture/**",
    ".agents",
    ".claude",
    "CLAUDE.md",
  ],
};
