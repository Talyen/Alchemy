import { createHash } from "node:crypto";
import { fileURLToPath, URL } from "node:url";
import { resolve } from "node:path";

import tailwind from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { reactCompilerPlugin } from "./scripts/lib/vite-react-compiler.mjs";
import { defineConfig, type Plugin } from "vite";
import { readRuntimeAsset } from "./scripts/localization/runtime-asset.mjs";
import { resolveDevPort } from "./scripts/lib/dev-port.mjs";
import { CHUNK_SIZE_WARNING_KB } from "./scripts/lib/verification/bundle-budget.mjs";
import { VITE_ALIAS_PATH, VITE_ALIAS_TARGET } from "./scripts/lib/vite-aliases.mjs";
import { rolldownCodeSplittingGroups } from "./scripts/lib/vite-chunks.mjs";
import { resolveSentryRelease, resolveSourcemapMode } from "./scripts/lib/release/sentry-release.mjs";
import { validateDesktopBuildConfig } from "./scripts/lib/release/desktop-build-config.mjs";
import { THIRD_PARTY_LICENSES_FILE } from "./scripts/lib/vite-licenses.mjs";
import { TRANSIENT_ARTIFACT_DIRS } from "./scripts/lib/clean-dev-artifacts.mjs";
import { resolveEdition, editionPolicy } from "./game-edition.mjs";

// Single port contract shared with scripts/lib/dev-port.mjs consumers (polling/stop/cleanup).
const devPort = resolveDevPort(process.env);

export default defineConfig(async ({ mode, command, isPreview }) => {
  if (!isPreview) readRuntimeAsset();
  const edition = resolveEdition(process.env.ALCHEMY_EDITION);
  const policy = editionPolicy(edition);
  const desktopConfig = mode === "desktop" && command === "build" ? validateDesktopBuildConfig() : undefined;
  const sentryEnabled =
    process.env.CI_RELEASE === "true" && desktopConfig?.sentryUploadEnabled && Boolean(desktopConfig.sentryDsn);

  return {
    define: { __ALCHEMY_EDITION__: JSON.stringify(edition) },
    base: mode === "desktop" ? "./" : "/",

    server: {
      open: mode !== "desktop",
      port: devPort,
      strictPort: true,
      watch: {
        ignored: TRANSIENT_ARTIFACT_DIRS.map((dir) => `**/${dir}/**`),
      },
    },
    preview: { open: false },
    plugins: [
      {
        name: "alchemy-build",
        configResolved(config) {
          if (!desktopConfig || process.env.CI_RELEASE !== "true") return;
          // CLI options override build defaults. Validate the final settings
          // before uploads or writes can leave packaging with a stale renderer.
          const rendererDirectory = fileURLToPath(new URL(policy.rendererDirectory, import.meta.url));
          if (resolve(config.root, config.build.outDir) !== rendererDirectory) {
            throw new Error(`Desktop releases must use the selected renderer directory: ${policy.rendererDirectory}`);
          }
          if (config.build.sourcemap === "inline") {
            throw new Error("Desktop releases cannot embed inline source maps in packaged JavaScript.");
          }
          if (sentryEnabled && config.build.sourcemap !== "hidden") {
            throw new Error("Production crash reporting requires hidden source maps; remove the source-map override.");
          }
        },
        generateBundle(_options, bundle) {
          const catalogs = Object.values(bundle).find(
            (entry) => entry.type === "asset" && /(?:^|\/)runtime-[^/]+\.json$/.test(entry.fileName),
          );
          if (!catalogs || catalogs.type !== "asset") throw new Error("Bundled localization asset is missing");
          this.emitFile({
            type: "asset",
            fileName: "localization.json",
            source: JSON.stringify({
              version: 1,
              catalog: catalogs.fileName,
              sha256: createHash("sha256").update(catalogs.source).digest("hex"),
            }),
          });
          this.emitFile({ type: "asset", fileName: "edition.json", source: JSON.stringify({ edition }) });
        },
      } satisfies Plugin,
      tailwind(),
      react(),
      !process.env.VITEST && reactCompilerPlugin(),
      command === "serve" &&
        process.env.ALCHEMY_ENABLE_CHECKER === "1" &&
        process.env.ALCHEMY_SKIP_CHECKER !== "1" &&
        (await import("vite-plugin-checker")).default({
          typescript: { tsconfigPath: "./tsconfig.json" },
        }),
      Boolean(process.env.ANALYZE) &&
        (await import("rollup-plugin-visualizer")).visualizer({
          open: !process.env.CI,
          gzipSize: true,
          brotliSize: true,
          filename: "reports/bundle-analysis.html",
        }),
      sentryEnabled &&
        (await import("@sentry/vite-plugin")).sentryVitePlugin({
          authToken: process.env.SENTRY_AUTH_TOKEN!,
          org: process.env.SENTRY_ORG!,
          project: process.env.SENTRY_PROJECT!,
          release: {
            name: resolveSentryRelease(),
          },
          // Do not add `assets` or `ignore` while package.json overrides glob to 15:
          // Sentry's filter for them crashes until it supports that version.
          sourcemaps: {
            filesToDeleteAfterUpload: [`${policy.rendererDirectory}/**/*.map`],
          },
          telemetry: false,
        }),
    ].filter(Boolean),
    build: {
      outDir: policy.rendererDirectory,
      // Desktop follows Electron 45; web QA uses Vite's interoperable browser baseline.
      target: mode === "desktop" ? "chrome156" : "baseline-widely-available",
      assetsInlineLimit: 4096,
      // Notices for bundled libraries. Packaging fails without this file.
      license: { fileName: THIRD_PARTY_LICENSES_FILE },
      reportCompressedSize: Boolean(process.env.ANALYZE),
      sourcemap: resolveSourcemapMode(mode),
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: rolldownCodeSplittingGroups(),
          },
        },
      },
      chunkSizeWarningLimit: CHUNK_SIZE_WARNING_KB,
    },
    resolve: {
      alias: {
        [VITE_ALIAS_PATH]: fileURLToPath(new URL(VITE_ALIAS_TARGET, import.meta.url)),
      },
    },
  };
});
