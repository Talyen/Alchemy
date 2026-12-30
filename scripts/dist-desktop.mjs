import { releaseEdition, assertPackageEdition } from "./lib/release/game-edition.mjs";
// Runs electron-builder for each target declared in steam/platforms.json.
import { mkdirSync, writeFileSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { assertSupportedTargets, targetPlatform, targetToBuilderFlag } from "./lib/release/desktop-artifact.mjs";
import { runStreamCommand } from "./lib/run-command.mjs";
import { resolveSentryRelease } from "./lib/release/sentry-release.mjs";
import { validateDesktopBuildConfig } from "./lib/release/desktop-build-config.mjs";
import { verifyDesktopRenderer } from "./lib/release/release-checks.mjs";
import { parseKnownFlags } from "./lib/cli-args.mjs";
import { defineScript, UsageError } from "./lib/script-run.mjs";
import { measureStorage } from "./lib/storage-footprint.mjs";
import { beginBuildAttempt, finishBuildAttempt, promotePackageAttempt } from "./lib/build-retention.mjs";

function parseArgs(argv = process.argv.slice(2)) {
  const { flags, rest } = parseKnownFlags(argv, { build: {}, dir: {}, uncompressed: {}, help: { short: "h" } });
  if (rest.length) throw new UsageError(`Unexpected packaging arguments: ${rest.join(", ")}`);
  if (flags.has("uncompressed") && process.env.CI_RELEASE === "true") {
    throw new UsageError("--uncompressed is for package checks; releases must be compressed.");
  }
  return flags;
}

function main(flags) {
  if (flags.has("help")) {
    console.log(
      "Usage: node scripts/dist-desktop.mjs [--build] [--dir] [--uncompressed]\nValidate the prepared desktop renderer and its bundle budget, then package it. --build first syncs the App ID and builds. --dir creates only the unpacked application. --uncompressed skips installer compression and its update map for faster package checks. Publishing stays disabled.",
    );
    return 0;
  }
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const selected = releaseEdition();
  const { targets } = JSON.parse(readFileSync(join(root, "steam/platforms.json"), "utf8"));
  assertSupportedTargets(targets);
  const { sentryDsn, sentryUploadEnabled, steamAppId, azureFields } = validateDesktopBuildConfig();
  if (flags.has("build")) {
    for (const script of ["sync:steam-appid", "build:desktop"]) {
      const result = runStreamCommand("npm", ["run", script], { cwd: root });
      if (result.error) throw result.error;
      if (result.status !== 0) return result.status ?? 1;
    }
  }
  const sentryRelease = resolveSentryRelease();
  if (process.env.CI_RELEASE === "true" && sentryUploadEnabled) {
    const pending = [join(root, selected.rendererDirectory)];
    while (pending.length > 0) {
      const directory = pending.pop();
      for (const entry of readdirSync(directory, { withFileTypes: true })) {
        const entryPath = join(directory, entry.name);
        if (entry.isDirectory()) pending.push(entryPath);
        if (entry.isFile() && entry.name.endsWith(".map")) {
          throw new Error(`Sentry upload completed but a source map was not removed: ${entryPath}`);
        }
      }
    }
  }

  // Publishing is an explicit release-workflow responsibility. electron-builder
  // otherwise infers publishing from CI environment variables.
  const packageDir = process.env.ALCHEMY_PACKAGE_DIR === "1" || flags.has("dir");
  const rendererIdentity = JSON.parse(readFileSync(join(root, selected.rendererDirectory, "edition.json"), "utf8"));
  assertPackageEdition(
    {
      gameEdition: selected.edition,
      steamAppId,
      steamDepotId: selected.steamDepotId,
      fullGameSteamAppId: selected.fullGameSteamAppId,
    },
    rendererIdentity,
  );
  verifyDesktopRenderer(join(root, selected.rendererDirectory));
  const budget = runStreamCommand("npm", ["run", "check:bundle"], { cwd: root });
  if (budget.error) throw budget.error;
  if (budget.status !== 0) return budget.status ?? 1;
  for (const target of targets) {
    const nativeTarget = `${targetPlatform(target)}-${target === "mac" ? process.arch : "x64"}`;
    const native = runStreamCommand(process.execPath, ["scripts/ensure-steamworks.mjs", "--target", nativeTarget], {
      cwd: root,
    });
    if (native.error) throw native.error;
    if (native.status !== 0) return native.status ?? 1;
  }
  const attempt = beginBuildAttempt(root, {
    kind: "package",
    target: selected.packageDirectory,
    eligible: process.env.CI_RELEASE !== "true" && process.platform !== "win32",
  });
  let success = false;
  try {
    const builderConfig = {
      ...JSON.parse(readFileSync(join(root, "package.json"), "utf8")).build,
      productName: selected.productName,
      appId: selected.appId,
      directories: { output: attempt.staging ?? selected.packageDirectory },
      files: ["desktop/**/*", "game-edition.mjs", `${selected.rendererDirectory}/**/*`, "!**/*.map", "package.json"],
      extraMetadata: {
        gameEdition: selected.edition,
        steamAppId: steamAppId ?? 480,
        steamDepotId: selected.steamDepotId ?? null,
        fullGameSteamAppId: selected.fullGameSteamAppId ?? 480,
      },
    };
    if (flags.has("uncompressed")) {
      builderConfig.compression = "store";
      builderConfig.nsis = { ...builderConfig.nsis, differentialPackage: false };
    }
    mkdirSync(join(root, "steam/build"), { recursive: true });
    const builderConfigPath = join(root, "steam/build", `electron-${selected.edition}.json`);
    writeFileSync(builderConfigPath, JSON.stringify(builderConfig));
    const builderArgs = ["--publish", "never", "--config", builderConfigPath, ...targets.map(targetToBuilderFlag)];
    if (packageDir) {
      builderArgs.push("--dir");
      // electron-builder's --dir bypasses target.arch and otherwise uses the host CPU.
      if (targets.includes("win")) builderArgs.push("--x64");
    }

    if (process.env.CI_RELEASE === "true" && sentryDsn) {
      builderArgs.push(
        "-c.extraMetadata.sentryEnabled=true",
        `-c.extraMetadata.sentryDsn=${sentryDsn}`,
        `-c.extraMetadata.sentryRelease=${sentryRelease}`,
      );
    }

    if (process.env.CI_RELEASE === "true") {
      builderArgs.push(`-c.extraMetadata.steamAppId=${steamAppId}`);
    }
    if (azureFields.publisherName) {
      for (const [key, value] of Object.entries(azureFields)) {
        builderArgs.push(`-c.win.azureSignOptions.${key}=${value}`);
      }
    }
    if (process.env.REQUIRE_CODE_SIGNING === "true") {
      builderArgs.push("-c.forceCodeSigning=true");
    }

    const result = runStreamCommand("npx", ["electron-builder", ...builderArgs], {
      cwd: root,
      env: { ...process.env, NODE_OPTIONS: "--no-deprecation" },
    });

    if (result.error) throw result.error;
    if ((result.status ?? 1) !== 0) return result.status ?? 1;

    if (attempt.staging) {
      // Reserve the canonical path exclusively; a concurrent or unknown output
      // must never be replaced. Promotion leaves staged failures isolated.
      promotePackageAttempt(root, attempt);
    }

    for (const target of targets) {
      const verifyResult = runStreamCommand(process.execPath, ["scripts/verify-desktop-package.mjs"], {
        cwd: root,
        env: { ...process.env, DESKTOP_TARGET: target },
      });
      if (verifyResult.error) throw verifyResult.error;
      if ((verifyResult.status ?? 1) !== 0) return verifyResult.status ?? 1;
    }
    const footprint = measureStorage(join(root, selected.packageDirectory));
    const reportDirectory = join(root, "reports/storage");
    mkdirSync(reportDirectory, { recursive: true });
    writeFileSync(
      join(reportDirectory, `package-${selected.edition}.json`),
      JSON.stringify(
        {
          version: 1,
          edition: selected.edition,
          targets,
          measuredAt: new Date().toISOString(),
          units: "logical bytes; symlinks excluded; output includes both installers and unpacked applications",
          ...footprint,
        },
        null,
        2,
      ) + "\n",
    );
    for (const [name, bytes] of Object.entries(footprint.children))
      console.log(`[package-storage] ${name} ${bytes} bytes`);
    success = true;
    return 0;
  } finally {
    finishBuildAttempt(root, attempt, success);
  }
}

defineScript(import.meta.url, main, {
  preflight: parseArgs,
  artifacts: !process.argv.includes("--help") && !process.argv.includes("-h"),
});
