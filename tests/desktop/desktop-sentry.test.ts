import { readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { PRIVATE_DATA_COLLECTION, resolveDataCollection } from "../fixtures/sentry-data-collection";

const require = createRequire(import.meta.url);
interface MainSentryModule {
  EXCLUDED_INTEGRATIONS: readonly string[];
  initializeMainSentry: (
    app: { getAppPath: () => string; getVersion: () => string; isPackaged: boolean },
    sentry: { init: (options: Record<string, unknown>) => void },
    metadata: { sentryEnabled: boolean; sentryDsn: string },
  ) => boolean;
}
const mainSentry = require("../../desktop/sentry.cjs") as MainSentryModule;

describe("desktop crash reporting", () => {
  // A renamed integration would silently start sending again after an SDK upgrade.
  it("excludes integrations by the names the installed SDK uses", () => {
    const directory = path.join(path.dirname(require.resolve("@sentry/electron/main")), "integrations");
    const source = readdirSync(directory, { recursive: true, encoding: "utf8" })
      .filter((file) => file.endsWith(".js"))
      .map((file) => readFileSync(path.join(directory, file), "utf8"))
      .join("\n");
    for (const name of mainSentry.EXCLUDED_INTEGRATIONS) expect(source).toContain(`name: '${name}'`);
  });

  it("stays disabled unless a packaged release explicitly enables it", () => {
    const init = vi.fn();
    const app = { getAppPath: () => ".", getVersion: () => "1.2.3", isPackaged: false };
    expect(
      mainSentry.initializeMainSentry(app, { init }, { sentryEnabled: true, sentryDsn: "https://public@example/1" }),
    ).toBe(false);
    expect(init).not.toHaveBeenCalled();
  });

  it("initializes non-fatally with basic error reporting", () => {
    const init = vi.fn();
    const app = { getAppPath: () => ".", getVersion: () => "1.2.3", isPackaged: true };
    expect(
      mainSentry.initializeMainSentry(app, { init }, { sentryEnabled: true, sentryDsn: "https://public@example/1" }),
    ).toBe(true);
    const options = init.mock.calls[0]?.[0] as {
      integrations: (defaults: Array<{ name: string }>) => Array<{ name: string }>;
      dataCollection: Record<string, unknown>;
      tracesSampleRate: number;
      beforeBreadcrumb: (breadcrumb: { category: string; message?: string }) => unknown;
    };
    const kept = { name: "OnUncaughtException" };
    expect(options.integrations([{ name: "SentryMinidump" }, kept, { name: "MainProcessSession" }])).toEqual([kept]);
    expect(resolveDataCollection(options)).toMatchObject(PRIVATE_DATA_COLLECTION);
    expect(options.tracesSampleRate).toBe(0);
    expect(options.beforeBreadcrumb({ category: "console", message: "Private Steam name or save payload" })).toBeNull();
    const breadcrumb = { category: "navigation", message: "Battle" };
    expect(options.beforeBreadcrumb(breadcrumb)).toBe(breadcrumb);
    expect(options).not.toHaveProperty("beforeSend");

    expect(mainSentry.initializeMainSentry(app, { init: () => void 0 }, { sentryEnabled: true, sentryDsn: "" })).toBe(
      false,
    );
    expect(
      mainSentry.initializeMainSentry(
        app,
        {
          init: () => {
            throw new Error("offline");
          },
        },
        { sentryEnabled: true, sentryDsn: "https://public@example/1" },
      ),
    ).toBe(false);
  });
});
