import os from "node:os";
import { defineConfig, devices } from "@playwright/test";
import {
  BROWSER_PREVIEW_PORT,
  PERF_PREVIEW_PORT,
  TIMEOUTS,
  playwrightCiSettings,
  playwrightRunMetadata,
  previewPortFromEnv,
  previewWebServer,
} from "./playwright-base";
import { PERF_VIEWPORT } from "../performance/viewport";

export { ELECTRON_PREVIEW_PORT, previewPortFromEnv } from "./playwright-base";

export type AlchemyPlaywrightPreset = "e2e" | "electron" | "performance";

export function createAlchemyPlaywrightConfig(preset: AlchemyPlaywrightPreset) {
  if (preset === "electron") {
    const isCi = !!process.env.CI;
    return defineConfig({
      metadata: playwrightRunMetadata(),
      testDir: "./tests/electron",
      testMatch: "**/*.spec.ts",
      ...(process.env.PLAYWRIGHT_ELECTRON_FULL === "1" ? {} : { grep: /@local-electron-smoke/ }),
      ...(process.env.ALCHEMY_INTERACTION_TIER === "nightly" ? {} : { grepInvert: /@interaction-nightly/ }),
      globalSetup: "./tests/electron/electron-global-setup.ts",
      // One worker still runs tests in order; this lets CI shards split long files.
      fullyParallel: true,
      workers: 1,
      timeout: TIMEOUTS.electron.timeout,
      globalTimeout: TIMEOUTS.electron.global,
      ...playwrightCiSettings({ isCi, defaultJsonOut: "reports/playwright-electron-results.json" }),
      preserveOutput: "failures-only",
    });
  }

  if (preset === "performance") {
    const previewPort = previewPortFromEnv("PLAYWRIGHT_PERF_PORT", PERF_PREVIEW_PORT);
    const isElectron = process.env.PLAYWRIGHT_PERF_ELECTRON === "1";
    const isTrace = process.env.PLAYWRIGHT_PERF_TRACE === "1";
    const soakBudget =
      process.env.PERF_SCENARIO === "memory-soak"
        ? Number.parseInt(process.env.PERF_MEASURE_MS ?? "1800000", 10) + 180_000
        : 0;
    return defineConfig({
      testDir: "./performance/scenarios",
      testMatch: "**/*.perf.ts",
      fullyParallel: false,
      workers: 1,
      retries: 0,
      timeout: isTrace ? TIMEOUTS.performance.trace : TIMEOUTS.performance.normal,
      globalTimeout: Math.max(TIMEOUTS.performance.global, soakBudget),
      forbidOnly: false,
      reporter: [["list"], ["./performance/reporter.ts"]],
      use: {
        baseURL: `http://127.0.0.1:${previewPort}`,
        headless: false,
        trace: "off",
        actionTimeout: TIMEOUTS.performance.action,
        viewport: { ...PERF_VIEWPORT },
      },
      webServer: {
        ...previewWebServer(previewPort),
        env: {
          ALCHEMY_DEV_PORT: String(previewPort),
          ...(process.env.ALCHEMY_RUN_ID ? { ALCHEMY_RUN_ID: process.env.ALCHEMY_RUN_ID } : {}),
        },
      },
      projects: [
        isElectron
          ? {
              name: "electron",
              use: {
                viewport: { ...PERF_VIEWPORT },
              },
            }
          : {
              name: "chromium",
              use: {
                ...devices["Desktop Chrome"],
                viewport: { ...PERF_VIEWPORT },
                deviceScaleFactor: 1,
                launchOptions: {
                  args: [
                    "--mute-audio",
                    "--disable-blink-features=AutomationControlled",
                    "--disable-background-timer-throttling",
                    "--disable-renderer-backgrounding",
                  ],
                },
              },
            },
      ],
    });
  }

  const viteMode = process.env.PLAYWRIGHT_VITE_MODE === "dev" ? "dev" : "preview";
  const port = previewPortFromEnv("PLAYWRIGHT_BROWSER_PREVIEW_PORT", BROWSER_PREVIEW_PORT);
  const isPrepush = process.env.PLAYWRIGHT_PREPUSH === "1";
  const isNightly = process.env.PLAYWRIGHT_NIGHTLY === "1";
  const isCi = !!process.env.CI && !isPrepush;
  const isFullE2eSuite = process.env.PLAYWRIGHT_E2E_FULL === "1";
  const maxFailures = isFullE2eSuite ? 5 : isCi ? 3 : 0;
  const defaultWorkers = Math.min(4, Math.max(2, os.cpus().length > 1 ? os.cpus().length - 1 : 2));
  // GitHub runners need headroom for Vite, Chromium, and failure diagnostics;
  // four workers per shard caused missed animation frames and action deadlines.
  const ciWorkers = isCi ? 2 : isNightly ? Math.min(6, Math.max(4, os.cpus().length)) : defaultWorkers;
  return defineConfig({
    metadata: playwrightRunMetadata(),
    testDir: "./tests/e2e/specs",
    testMatch: "**/*.spec.ts",
    fullyParallel: true,
    maxFailures: isPrepush ? 5 : maxFailures,
    workers: isPrepush ? 2 : ciWorkers,
    globalTimeout: TIMEOUTS.e2e.global,
    timeout: isCi ? TIMEOUTS.e2e.ci : TIMEOUTS.e2e.local,
    ...playwrightCiSettings({ isCi, defaultJsonOut: "reports/playwright-results.json" }),
    preserveOutput: "failures-only",
    use: {
      baseURL: `http://127.0.0.1:${port}`,
      screenshot: "only-on-failure",
      trace: isPrepush ? "off" : isCi ? "on-first-retry" : "retain-on-failure",
      actionTimeout: isCi ? TIMEOUTS.e2e.actionCi : TIMEOUTS.e2e.actionLocal,
      launchOptions: { args: ["--mute-audio"] },
      ...(process.env.PLAYWRIGHT_COLD_BOOT === "1"
        ? {}
        : {
            storageState: {
              cookies: [],
              origins: [
                {
                  origin: `http://127.0.0.1:${port}`,
                  localStorage: [{ name: "alchemy-skip-loading-screen", value: "true" }],
                },
              ],
            },
          }),
    },
    webServer: {
      ...previewWebServer(port, { mode: viteMode }),
      env: {
        ALCHEMY_DEV_PORT: String(port),
        ALCHEMY_SKIP_CHECKER: "1",
        ...(process.env.ALCHEMY_RUN_ID ? { ALCHEMY_RUN_ID: process.env.ALCHEMY_RUN_ID } : {}),
      },
    },
    projects: [
      {
        name: "chromium",
        use: { ...devices["Desktop Chrome"], viewport: { width: 1920, height: 1080 } },
      },
    ],
  });
}
