import { createCleanup } from "@/lib/cleanup";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  commandExposure,
  firstOutputLine,
  failureSummary,
  outputStats,
  sanitizeOutput,
  tailOutput,
  writeFailureDigest,
} from "../../scripts/lib/compact-output.mjs";
import {
  resolveRoutePlan,
  resolveRoutes,
  validateRouteCatalog,
} from "../../scripts/lib/verification/change-routes.mjs";
import { TEST_SUITES, validateTestSuitePaths } from "../../scripts/lib/verification/test-commands.mjs";
import { formatRouteHintLine, routeHintForPath } from "../../scripts/lib/agent/route-hints.mjs";
import { formatPlan, filterPlanCommands, parseVerifyArgs } from "../../scripts/verify-changed.mjs";
import { batchUnitCommands } from "../../scripts/lib/verification/unit-batch.mjs";

describe("verification selection", () => {
  it("combines related, owner and changed coverage without losing unknown dependencies or non-unit gates", () => {
    const plan = batchUnitCommands(
      resolveRoutePlan([
        "src/lib/performance/marks.ts",
        "src/lib/unknown-owner.ts",
        "tests/components/error-boundary.test.tsx",
        "tests/performance/discovery-case.test.ts",
        "CONTRIBUTING.md",
      ]),
    );
    expect(plan.commands.map((command) => command.key).sort()).toEqual(["docs-check", "unit-batch"]);
    const batch = plan.commands.find((command) => command.key === "unit-batch")!;
    expect(JSON.parse(batch.args.at(-1)!)).toEqual({
      related: ["src/lib/performance/marks.ts", "src/lib/unknown-owner.ts"],
      selectors: ["tests/performance", "tests/lib/performance", "tests/components/error-boundary.test.tsx"],
      maxWorkers: 1,
    });
    const full = filterPlanCommands(resolveRoutePlan(["scripts/check.mjs"]), new Set(["all-units"]));
    expect(batchUnitCommands(full)).toEqual(full);
    expect(resolveRoutePlan(["performance/battle-setup.ts"]).commands.map((command) => command.key)).toEqual([
      "unit-performance",
    ]);
  });
  it("normalizes absolute and relative files and expands directories before selecting coverage", () => {
    const file = "src/features/alchemy/shared/storage/io.ts";
    expect(resolveRoutePlan([path.resolve(file), "./" + file])).toEqual(resolveRoutePlan([file]));
    for (const directory of ["scripts", "scripts/", path.resolve("scripts")]) {
      const selected = parseVerifyArgs([directory, "--plan"]).paths;
      expect(selected).toContain("scripts/check.mjs");
      expect(resolveRoutePlan(selected).commands.map((command) => command.key)).toContain("unit-tooling");
    }
    expect(() => parseVerifyArgs(["../outside.ts"])).toThrow("outside repository");
  });

  it("validates category owners and executable test selections", () => {
    expect(validateRouteCatalog()).toEqual([]);
    expect(validateTestSuitePaths(process.cwd(), TEST_SUITES.shipUnit)).toEqual([]);
  });

  it("selects dependency-related tests for ordinary runtime changes", () => {
    const plan = resolveRoutePlan(["src/lib/battle/damage-calc.ts"]);
    expect(plan.routes.map((route) => route.id)).toEqual(["runtime"]);
    expect(plan.commands.map((command) => command.key)).toEqual(["related"]);
    expect(plan.commands[0]?.args).toEqual([
      "scripts/run-compact.mjs",
      "vitest",
      "related",
      "--maxWorkers=1",
      "src/lib/battle/damage-calc.ts",
      "--run",
      "--passWithNoTests",
    ]);
  });

  it("uses complete unit coverage for oversized selections while preserving non-unit gates", () => {
    const paths = [
      ...Array.from({ length: 500 }, (_, index) => `src/lib/example-${index}.ts`),
      "scripts/sync-generated.mjs",
    ];
    const plan = resolveRoutePlan(paths);
    expect(plan.commands.map((command) => command.key)).toEqual(["assets-check", "unit-all"]);
    expect(plan.commands.find((command) => command.key === "unit-all")?.args).toEqual(["run", "test:unit"]);
  });

  it("loads a large selection losslessly from a JSON file", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "verify-paths-"));
    using _scopeCleanup = createCleanup(() => fs.rmSync(root, { recursive: true, force: true }));

    const filename = path.join(root, "paths.json");
    const paths = ["src/App.tsx", "scripts/check.mjs"];
    fs.writeFileSync(filename, JSON.stringify(paths));
    expect(parseVerifyArgs(["--paths-file", filename, "--plan"]).paths).toEqual(paths);
    expect(() => parseVerifyArgs(["--paths-file", filename, "--diff"])).toThrow("Choose");
  });

  it("executes changed tests directly", () => {
    const filePath = "tests/lib/battle/damage-calc.test.ts";
    const plan = resolveRoutePlan([filePath]);
    expect(plan.routes.map((route) => route.id)).toEqual(["unit-test"]);
    expect(plan.commands[0]).toMatchObject({
      key: "unit-changed",
      args: ["scripts/run-compact.mjs", "vitest", "run", filePath],
    });
  });

  it("omits retired test files without losing surviving tests or risk escalations", () => {
    const retired = "tests/lib/battle/retired-coverage.test.ts";
    const surviving = "tests/lib/battle/damage-calc.test.ts";
    expect(fs.existsSync(retired)).toBe(false);
    const plan = resolveRoutePlan([retired, surviving]);
    expect(plan.paths).toEqual([retired, surviving]);
    expect(plan.commands).toEqual([
      expect.objectContaining({ key: "unit-changed", args: ["scripts/run-compact.mjs", "vitest", "run", surviving] }),
    ]);
    expect(resolveRoutePlan([retired]).commands).toEqual([]);
    expect(resolveRoutePlan(["tests/desktop/retired-coverage.test.ts"]).commands.map((command) => command.key)).toEqual(
      ["unit-desktop"],
    );
  });

  it("runs repository-reading tooling tests exactly once", () => {
    expect(resolveRoutePlan(["scripts/check.mjs"]).commands.map((command) => command.key)).toEqual(["unit-tooling"]);
    expect(
      resolveRoutePlan(["scripts/check-documentation-contract.mjs"]).commands.map((command) => command.key),
    ).toEqual(["docs-check", "unit-tooling"]);
    expect(resolveRoutePlan(["tests/scripts/check.test.ts"]).commands.map((command) => command.key)).toEqual([
      "unit-tooling",
    ]);
    expect(
      resolveRoutePlan(["tests/architecture/asset-loading-contract.test.ts"]).commands.map((command) => command.key),
    ).toEqual(["unit-tooling"]);
  });

  it("preserves gameplay test selection alongside tooling changes", () => {
    const runtimePath = "src/lib/battle/damage-calc.ts";
    const plan = resolveRoutePlan(["scripts/check.mjs", runtimePath, "src/lib/game-data/effects/BATTLE_HANDLERS.md"]);
    expect(plan.commands.map((command) => command.key)).toEqual(["docs-check", "unit-tooling", "related"]);
    expect(plan.commands.find((command) => command.key === "related")?.args).toEqual([
      "scripts/run-compact.mjs",
      "vitest",
      "related",
      "--maxWorkers=1",
      runtimePath,
      "--run",
      "--passWithNoTests",
    ]);
  });

  it("adds only the retained risk escalations", () => {
    expect(
      resolveRoutePlan(["src/features/alchemy/shared/storage/io.ts"]).commands.map((command) => command.key),
    ).toEqual(["unit-interactions", "related", "unit-save"]);
    expect(resolveRoutePlan(["scripts/assets/core-assets.mjs"]).commands.map((command) => command.key)).toEqual([
      "assets-check",
      "unit-tooling",
    ]);
    expect(resolveRoutePlan(["desktop/main.cjs"]).commands.map((command) => command.key)).toEqual([
      "related",
      "unit-desktop",
    ]);
    expect(resolveRoutePlan(["src/lib/balance/report-run.ts"]).commands.map((command) => command.key)).toEqual([
      "related",
      "report-balance",
    ]);
  });

  it("keeps documentation free of unit, build, and browser work", () => {
    const plan = resolveRoutePlan([
      "Docs/new-guide.md",
      "scripts/README.md",
      "src/features/alchemy/shared/storage/MIGRATIONS.md",
      "tests/e2e/README.md",
    ]);
    expect(resolveRoutes(plan.paths).map((route) => route.id)).toEqual(["documentation"]);
    expect(plan.commands.map((command) => command.key)).toEqual(["docs-check"]);
    expect(formatPlan(plan)).toContain("documentation checks");
  });

  it("treats browser specs as explicit local debugging flows", () => {
    expect(resolveRoutePlan(["tests/e2e/specs/shop-and-rewards.spec.ts"]).commands).toEqual([]);
  });

  it("runs changed tests only when the selected suite does not already cover them", () => {
    const plan = resolveRoutePlan([
      "scripts/lib/run-command.mjs",
      "tests/scripts/script-reliability.test.ts",
      "tests/lib/game-data/keywords.test.ts",
    ]);
    expect(plan.commands.map((command) => command.key)).toEqual(["unit-tooling", "unit-changed"]);
    expect(plan.commands[1].args).toEqual([
      "scripts/run-compact.mjs",
      "vitest",
      "run",
      "tests/lib/game-data/keywords.test.ts",
    ]);
  });

  it("retains desktop and browser selection after folder moves", () => {
    expect(resolveRoutePlan(["tests/desktop/desktop-security.test.ts"]).commands.map((command) => command.key)).toEqual(
      ["unit-desktop"],
    );
    for (const file of ["tests/electron/electron-helpers.ts", "tests/electron/electron-global-setup.ts"]) {
      expect(resolveRoutes([file]).map((route) => route.id)).toEqual(["browser-test"]);
    }
  });

  it("keeps uncategorized executable selection honest", () => {
    const plan = resolveRoutePlan(["custom/tool.mjs"]);
    expect(plan.routes.map((route) => route.id)).toEqual(["unknown"]);
    expect(plan.commands.map((command) => command.key)).toEqual(["related"]);
    expect(formatPlan(plan)).toContain("uncategorized paths");
  });

  it("skips documentation checks on request without losing other escalations", () => {
    const plan = resolveRoutePlan(["scripts/check.mjs", "src/lib/battle/damage-calc.ts", "Docs/guide.md"]);
    expect(plan.commands.map((command) => command.key)).toContain("docs-check");
    const filtered = filterPlanCommands(plan, new Set(["full", "skip-docs-check"]));
    expect(filtered.commands.map((command) => command.key)).not.toContain("docs-check");
    expect(filtered.commands.map((command) => command.key)).toEqual(
      plan.commands.map((command) => command.key).filter((key) => key !== "docs-check"),
    );
    expect(filterPlanCommands(plan, new Set(["full"])).commands).toBe(plan.commands);
  });

  it("rejects unknown verify flags before running commands", () => {
    expect(parseVerifyArgs(["src/App.tsx", "--plan"]).flags).toEqual(new Set(["plan"]));
    expect(() => parseVerifyArgs(["src/App.tsx", "--pla"])).toThrow("Unknown verify option: --pla");
  });
});

describe("verification diagnostics", () => {
  it("measures raw and exposed output", () => {
    expect(outputStats("first\nsecond")).toEqual({ bytes: 12, lines: 2 });
    expect(
      commandExposure({
        key: "fixture",
        label: "fixture",
        command: "npm test",
        result: { output: "0123456789", status: 1, elapsedMs: 15.4 },
        exposedOutput: "6789",
      }),
    ).toMatchObject({ rawBytes: 10, exposedBytes: 4, omittedBytes: 6, omittedPercent: 60 });
  });

  it("writes a bounded digest and separate full log", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "verify-digest-"));
    using _scopeCleanup = createCleanup(() => fs.rmSync(root, { recursive: true, force: true }));

    const repeated = "Error: repeated failure\n at same.ts:10\n".repeat(200);
    const result = {
      status: 1,
      elapsedMs: 10,
      output: `${repeated}TypeError: independent cause\n at other.ts:2\n${repeated}`,
    };
    const files = writeFailureDigest(
      root,
      { key: "test", label: "test", command: "npm", args: ["test"], reason: "fixture" },
      result,
      "run-id",
      0,
    );
    const digest = fs.readFileSync(files.digestPath, "utf8");
    expect(Buffer.byteLength(digest)).toBeLessThan(4_000);
    expect(digest).toContain("TypeError: independent cause");
    expect(digest).toContain("at other.ts:2");
    expect(digest.match(/Error: repeated failure/gu)).toHaveLength(1);
    expect(digest).toContain("L1 (400 occurrences; last L801)");
    const log = fs.readFileSync(files.logPath, "utf8");
    expect(log).toBe(result.output);
    expect(log.split("\n")[800]).toBe("Error: repeated failure");
  });

  it("bounds Unicode diagnostics even when the budget cannot fit an omission marker", () => {
    const output = "Error: " + "😀é".repeat(1000);
    for (const budget of [0, 1, 10, 25, 64, 4000]) {
      for (const summarize of [tailOutput, failureSummary]) {
        const result = summarize(output, budget);
        expect(Buffer.byteLength(result)).toBeLessThanOrEqual(budget);
        expect(result).not.toContain("\uFFFD");
      }
    }
    for (const budget of [NaN, Infinity, -1, 1.5]) {
      expect(() => tailOutput(output, budget)).toThrow("byte budget");
      expect(() => failureSummary(output, budget)).toThrow("byte budget");
    }
  });

  it("retains failed leaf checker causes and clips huge individual lines", () => {
    const output = [
      "[checks] Error: wrapper failure",
      "[checks] exited with code 1",
      "[checks] [types] TypeError: actual compiler cause",
      "[checks] [types] exited with code 1",
      "[checks] [lint] Error: " + "😀".repeat(10000),
      "[checks] [lint] exited with code 1",
    ].join("\n");
    const result = failureSummary(output);
    expect(result).toContain("actual compiler cause");
    expect(result).toContain("Failed [checks]/[lint]");
    expect(result).toContain("line clipped");
    expect(result).not.toContain("wrapper failure");
    expect(Buffer.byteLength(result)).toBeLessThanOrEqual(4000);
  });

  it("keeps compact output useful", () => {
    expect(firstOutputLine("\nTimeoutError: locator.click\nstack")).toBe("TimeoutError: locator.click");
    expect(firstOutputLine(" \r\n\x1b[31m  useful  \x1b[0m\r\n" + "noise\n".repeat(1000))).toBe("useful");
    expect(firstOutputLine(" \n\t\r\n")).toBe("(no diagnostic output)");
    expect(tailOutput("x".repeat(30), 10)).toBe("x".repeat(10));
    expect(tailOutput("x".repeat(300), 100)).toContain("bytes omitted");
    expect(sanitizeOutput("\u001b[31mError\u001b[0m\u0000\nnext")).toBe("Error\nnext");
  });
});

describe("route hints", () => {
  it("keeps reports from another checkout readable without selecting external paths", () => {
    expect(routeHintForPath("/old-checkout/tests/example.test.ts")).toEqual({ routes: ["unknown"], focusedE2E: [] });
  });

  it("names only the retained save-focused E2E from changed paths", () => {
    const save = routeHintForPath("src/features/alchemy/shared/storage/io.ts");
    expect(save.focusedE2E).toContain("save");
    expect(formatRouteHintLine(save)).toContain("CI focused E2E: save");

    const shop = routeHintForPath("src/features/alchemy/run-loop/screens/alchemist-shop-screen.tsx");
    expect(shop.focusedE2E).toEqual([]);

    const shopDomain = routeHintForPath("src/features/alchemy/run-loop/shop/create-shop-actions.ts");
    expect(shopDomain.focusedE2E).toEqual([]);
  });
});

it("selects connected progress coverage once for asynchronous flow owners", () => {
  for (const owner of [
    "src/features/alchemy/run-loop/battle/battle-card-play.ts",
    "src/app/autosave-lifecycle.ts",
    "src/features/alchemy/shell/screen-navigation.ts",
    "src/features/alchemy/meta/screens/armory/use-armory-transfers.ts",
  ]) {
    const plan = resolveRoutePlan([owner, "tests/interaction/battle.dom.test.tsx"]);
    expect(plan.commands.filter((command) => command.key === "unit-interactions")).toHaveLength(1);
    expect(plan.commands.find((command) => command.key === "related")?.args).toEqual(
      expect.arrayContaining(["--exclude", "tests/interaction/battle.dom.test.tsx"]),
    );
    expect(plan.commands.find((command) => command.key === "unit-changed")?.args ?? []).not.toContain(
      "tests/interaction/battle.dom.test.tsx",
    );
  }
});

it("selects lifecycle families without suppressing other related interaction tests", () => {
  const plan = resolveRoutePlan(["src/features/alchemy/meta/screens/options/use-settings-controls.ts"]);
  const selected = plan.commands.find((command) => command.key === "unit-interactions");
  expect(selected?.args).toEqual([
    "run",
    "test:unit",
    "--",
    "tests/interaction/navigation.dom.test.ts",
    "tests/interaction/overlays.dom.test.tsx",
  ]);
  const related = plan.commands.find((command) => command.key === "related");
  expect(related?.args).toContain("tests/interaction/navigation.dom.test.ts");
  expect(related?.args).not.toContain("tests/interaction/**");
  expect(related?.args).not.toContain("tests/interaction/persistence.dom.test.ts");
  for (const file of selected?.args.filter((arg) => arg.startsWith("tests/")) ?? [])
    expect(fs.existsSync(file)).toBe(true);
  expect(resolveRoutePlan(["src/features/alchemy/shared/storage/io.ts"]).commands[0]?.args).toEqual([
    "run",
    "test:unit",
    "--",
    "tests/interaction/persistence.dom.test.ts",
  ]);
  expect(resolveRoutePlan(["src/features/alchemy/shared/ui/use-fade.tsx"]).commands[0]?.args).toEqual([
    "run",
    "test:unit",
    "--",
    "tests/interaction",
  ]);
});

it("keeps presentation edits dependency-selected while preserving lifecycle fallback coverage", () => {
  for (const file of [
    "src/features/alchemy/run-loop/screens/campfire-screen.tsx",
    "src/features/alchemy/run-loop/screens/battle-screen/hand.tsx",
    "src/features/alchemy/shared/ui/trait-box.tsx",
    "src/features/alchemy/shared/config/game-data-catalog.ts",
    "src/app/playthrough/report.ts",
  ]) {
    const plan = resolveRoutePlan([file]);
    expect(
      plan.commands.some((command) => command.key === "unit-interactions"),
      file,
    ).toBe(false);
    expect(plan.commands.find((command) => command.key === "related")?.args, file).toContain(file);
  }
  const fallback = resolveRoutePlan(["src/features/alchemy/shared/stores/session/session-runtime.ts"]);
  expect(fallback.commands.find((command) => command.key === "unit-interactions")?.args).toContain("tests/interaction");
});
