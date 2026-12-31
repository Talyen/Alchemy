import { globSync, readFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import path from "node:path";
import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vitest/config";
import { VITEST_MAX_WORKERS } from "./scripts/lib/verification/test-concurrency.mjs";
import { SSR_OPTIMIZE_INCLUDE, VITE_ALIAS_PATH, VITE_ALIAS_TARGET } from "./scripts/lib/vite-aliases.mjs";
import { assetUrlPlugin } from "./tests/helpers/asset-url-plugin.ts";
import { ciTimeout } from "./tests/helpers/ci-timeout.ts";

const timeouts = {
  testTimeout: ciTimeout(5_000),
  hookTimeout: ciTimeout(10_000),
};

const excludedTestPaths = [
  "tests/balance/**",
  "tests/playthrough/**",
  ...(process.env.VITEST_EXCLUDE_SCRIPTS === "1" ? ["tests/scripts/**"] : []),
];
const domTypeScriptPatterns = ["tests/**/*.dom.test.ts", "tests/**/use-*.test.ts", "tests/**/*-hook.test.ts"];
/** Pure rules and content suites: no DOM, stores or services, so files can share loaded modules. */
const engineTestDirectories = [
  "battle",
  "game-data",
  "gear",
  "validation",
  "content-validation",
  "content-systems",
  "routing",
  "loot",
  "alchemist",
  "mystery",
  "corruption",
];
// Module mocks and globals outlive their file when modules are shared, so those files stay isolated.
const NEEDS_ISOLATION = /\bvi\.(?:mock|doMock|hoisted|resetModules|stubGlobal|stubEnv|useFakeTimers)\b/u;
const engineTests = globSync(`tests/lib/{${engineTestDirectories.join(",")}}/**/*.test.ts`, {
  cwd: import.meta.dirname,
})
  .map((file) => file.replaceAll("\\", "/"))
  .filter((file) => !NEEDS_ISOLATION.test(readFileSync(path.join(import.meta.dirname, file), "utf8")));
const sharedProjectConfig = {
  restoreMocks: true,
  ...timeouts,
  slowTestThreshold: 1_000,
  pool: "threads" as const,
  deps: {
    optimizer: {
      ssr: {
        include: [...SSR_OPTIMIZE_INCLUDE],
      },
    },
  },
};

// Vitest owns the test/coverage config. vite.config.ts must not duplicate the `test` field;
// `vite --help` vs `vitest --help` each read their own config file.
export default defineConfig({
  plugins: [assetUrlPlugin()],
  resolve: {
    alias: {
      [VITE_ALIAS_PATH]: fileURLToPath(new URL(VITE_ALIAS_TARGET, import.meta.url)),
    },
  },
  test: {
    ...timeouts,
    maxWorkers: Math.min(
      VITEST_MAX_WORKERS,
      Math.max(1, process.env.CI ? availableParallelism() : availableParallelism() - 1),
    ),
    projects: [
      {
        extends: true,
        test: {
          ...sharedProjectConfig,
          name: "node",
          include: ["tests/**/*.test.ts"],
          exclude: [...excludedTestPaths, ...domTypeScriptPatterns, ...engineTests],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          ...sharedProjectConfig,
          name: "engine",
          include: engineTests,
          exclude: domTypeScriptPatterns,
          environment: "node",
          isolate: false,
        },
      },
      {
        extends: true,
        test: {
          ...sharedProjectConfig,
          name: "dom",
          include: ["tests/**/*.test.tsx", ...domTypeScriptPatterns],
          exclude: excludedTestPaths,
          environment: "./tests/jsdom-environment.ts",
          setupFiles: ["tests/setup-dom.ts"],
        },
      },
    ],
    coverage: {
      provider: "v8",
      include: ["src/lib/**", "src/features/alchemy/**"],
      exclude: [
        "src/**/types.ts",
        "src/**/assets.ts",
        "src/features/alchemy/shared/ui/**",
        "src/features/alchemy/meta/screens/**",
        "src/features/alchemy/run-setup/screens/**",
        "src/features/alchemy/run-loop/screens/**",
        "tests/**",
        "**/*.md",
      ],
      // Kept about two points under current coverage so nightly reports real losses.
      thresholds: {
        lines: 94,
        functions: 92,
        branches: 88,
        statements: 92,
      },
    },
  },
});
