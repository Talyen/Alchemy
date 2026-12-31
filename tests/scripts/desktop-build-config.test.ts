import { temporaryDirectories, runNode, copyFixtureScripts, copyFixtureFiles } from "../helpers/script-fixtures";
import { packCatalogs } from "../../src/lib/localization/catalog-format.mjs";
import languages from "../../src/lib/localization/locales/languages.json";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { validateDesktopBuildConfig } from "../../scripts/lib/release/desktop-build-config.mjs";

const release = { CI_RELEASE: "true", STEAM_APP_ID: "123456", STEAM_DEPOT_ID: "123457" };
const sentry = { SENTRY_DSN: "dsn", SENTRY_AUTH_TOKEN: "token", SENTRY_ORG: "org", SENTRY_PROJECT: "project" };

const createTemporaryDirectory = temporaryDirectories();

describe("desktop build configuration", () => {
  it.each([
    ["--desktop", "--mode", "production"],
    ["--desktop", "--mode=production"],
    ["--desktop", "-m", "production"],
    ["--mode=desktop", "--mode", "production"],
    ["--mode", "production", "--mode=desktop"],
  ])("rejects conflicting target options before any work (%j)", (...args) => {
    const result = runNode(["scripts/build-verified.mjs", ...args], { cwd: new URL("../..", import.meta.url) });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Conflicting build modes");
    expect(result.stdout).toBe("");
  });

  it("accepts local builds and releases with optional crash reporting", () => {
    expect(validateDesktopBuildConfig({}).sentryUploadEnabled).toBe(false);
    expect(validateDesktopBuildConfig(release).steamAppId).toBe("123456");
    expect(validateDesktopBuildConfig({ ...release, ...sentry }).sentryUploadEnabled).toBe(true);
    expect(validateDesktopBuildConfig({ ...sentry, ALCHEMY_SKIP_SOURCEMAP: "1" }).sentryUploadEnabled).toBe(true);
    expect(validateDesktopBuildConfig({ ...release, ALCHEMY_SKIP_SOURCEMAP: "1" }).sentryUploadEnabled).toBe(false);
    expect(validateDesktopBuildConfig({ ...release, STEAM_APP_ID: " 00123456 " }).steamAppId).toBe("00123456");
  });

  it.each(["", "abc", "-1", "0", "480garbage", "0480", "1.5", "1e6", "0x123", "9007199254740992"])(
    "rejects invalid production Steam App ID %j",
    (steamAppId) => {
      expect(() => validateDesktopBuildConfig({ ...release, STEAM_APP_ID: steamAppId })).toThrow(
        "production Steam App ID",
      );
    },
  );

  it.each([
    [{ ...release, STEAM_APP_ID: "480" }, "production Steam App ID"],
    [{ CI_RELEASE: "true" }, "production Steam App ID"],
    [{ ...release, SENTRY_AUTH_TOKEN: "token" }, "configuration is partial"],
    [{ ...release, SENTRY_DSN: "dsn" }, "both the public DSN"],
    [{ ...release, ...sentry, SENTRY_DSN: "" }, "both the public DSN"],
    [{ ...release, ...sentry, ALCHEMY_SKIP_SOURCEMAP: "1" }, "requires source maps"],
    [{ ...release, AZURE_CODE_SIGNING_ENDPOINT: "endpoint" }, "all four public signing values"],
  ] as const)("rejects incomplete release settings: %j", (env, message) => {
    expect(() => validateDesktopBuildConfig(env)).toThrow(message);
  });

  it.each([["--desktop"], ["--mode", "desktop"], ["--mode=desktop"]])(
    "rejects invalid configuration before generated checks or Vite (%j)",
    (...args) => {
      const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(SENTRY_|AZURE_)/u.test(key)));
      const result = runNode(["scripts/build-verified.mjs", ...args], {
        cwd: new URL("../..", import.meta.url),
        env: { ...env, ...release, AZURE_CODE_SIGNING_ENDPOINT: "endpoint" },
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("all four public signing values");
      expect(result.stdout).toBe("");
    },
  );
});

describe("build command forwarding", () => {
  it("shows desktop help without release credentials or generated-output checks", () => {
    const env = Object.fromEntries(
      Object.entries(process.env).filter(([key]) => !/^(SENTRY_|AZURE_|STEAM_)/u.test(key)),
    );
    const result = runNode(["scripts/build-verified.mjs", "--desktop", "--help", "--live"], {
      cwd: new URL("../..", import.meta.url),
      env: { ...env, CI_RELEASE: "true" },
    });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("vite build [root]");
    expect(result.stdout).not.toContain("Version metadata");
  });

  it.each(["--live", "--verbose"])("consumes %s while forwarding Vite options", (flag) => {
    const result = runNode(
      [
        "scripts/build-verified.mjs",
        flag,
        "vite",
        "build",
        "--mode",
        "build",
        "--outDir",
        "unused-help-output",
        "--help",
      ],
      { cwd: new URL("../..", import.meta.url) },
    );
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("vite build [root]");
    expect(result.stdout).not.toContain("Full log:");
  });
});

function packagingFixture(edition: "full" | "demo", html = '<script type="module" src="./assets/index.js"></script>') {
  const root = createTemporaryDirectory("alchemy-packaging-");

  const repo = new URL("../..", import.meta.url);
  // Keep all packaging writes in a temporary project, including generated config.
  copyFixtureScripts(root);
  copyFixtureFiles(root, [
    "package.json",
    "game-edition.mjs",
    "desktop/package-layout.cjs",
    "steam/platforms.json",
    "src/lib/localization/catalog-format.mjs",
    "src/lib/localization/locales/languages.json",
  ]);
  symlinkSync(
    new URL("node_modules", repo),
    join(root, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );
  const renderer = edition === "demo" ? "dist-demo" : "dist";
  // The builder is stubbed below; represent its output for size accounting.
  mkdirSync(join(root, edition === "demo" ? "release-desktop-demo" : "release-desktop", "win-unpacked"), {
    recursive: true,
  });
  mkdirSync(join(root, renderer, "assets"), { recursive: true });
  writeFileSync(join(root, renderer, "edition.json"), JSON.stringify({ edition }));
  const catalog = JSON.stringify(
    packCatalogs(
      Object.fromEntries(
        Object.keys(languages).map((locale) => [locale, { play: locale === "de" ? "Spielen" : "Play" }]),
      ),
      {},
    ),
  );
  writeFileSync(join(root, renderer, "assets/runtime-fixture.json"), catalog);
  writeFileSync(
    join(root, renderer, "localization.json"),
    JSON.stringify({
      version: 1,
      catalog: "assets/runtime-fixture.json",
      sha256: createHash("sha256").update(catalog).digest("hex"),
    }),
  );
  writeFileSync(join(root, renderer, "index.html"), html);
  writeFileSync(join(root, renderer, "assets/index.js"), "console.log('ready');");
  mkdirSync(join(root, renderer, "licenses"));
  writeFileSync(join(root, renderer, "licenses/third-party.md"), "bundled library notices");
  for (const [asset, bytes] of Object.entries({
    "Music/Menu 1.mp3": "music bytes",
    "sounds/click.ogg": "sound bytes",
  })) {
    for (const directory of ["public", renderer]) {
      const target = join(root, directory, asset);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, bytes);
    }
  }
  return root;
}

function packageRenderer(
  root: string,
  edition: "full" | "demo",
  viaEnvironment = false,
  args?: string[],
  failScript = "",
  createBuilderOutput = false,
  release = false,
) {
  const source = `import cp from 'node:child_process';
    import fs from 'node:fs';
    import { syncBuiltinESMExports } from 'node:module';
    const spawnSync = cp.spawnSync;
    cp.spawnSync = (command, args, options) => {
      if (command === 'python3') return spawnSync(command, args, options);
      console.log(JSON.stringify(args));
      if (${createBuilderOutput} && args.includes('--config')) {
        const config = JSON.parse(fs.readFileSync(args[args.indexOf('--config') + 1], 'utf8'));
        fs.mkdirSync(config.directories.output + '/win-unpacked', { recursive: true });
        fs.writeFileSync(config.directories.output + '/win-unpacked/generated', 'package');
      }
      return { status: args.includes(${JSON.stringify(failScript)}) ? 3 : 0 }; };
    syncBuiltinESMExports();
    process.argv = [process.execPath, 'scripts/dist-desktop.mjs', ...${JSON.stringify(args ?? (viaEnvironment ? [] : ["--dir"]))}];
    await import('./scripts/dist-desktop.mjs');`;
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !/^(SENTRY_|AZURE_|STEAM_|ALCHEMY_)/u.test(key)),
  );
  return runNode(["--input-type=module", "-e", source], {
    cwd: root,
    env: {
      ...env,
      CI_RELEASE: String(release),
      ALCHEMY_EDITION: edition,
      ALCHEMY_PACKAGE_DIR: viaEnvironment ? "1" : "0",
    },
  });
}

it.each([
  [{}, "non-empty target list"],
  [{ targets: ["constructor"] }, "Unsupported desktop target"],
  [{ targets: [["win"]] }, "Unsupported desktop target"],
] as const)("rejects an invalid packaging target list before starting the build (%j)", (config, error) => {
  const root = packagingFixture("full");
  writeFileSync(join(root, "steam/platforms.json"), JSON.stringify(config));
  const result = packageRenderer(root, "full", false, ["--build"]);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(error);
  expect(result.stdout).toBe("");
});

it("skips installer compression for package checks", () => {
  const root = packagingFixture("full");
  const result = packageRenderer(root, "full", false, ["--uncompressed"]);
  expect(result.status, result.stderr).toBe(0);
  expect(JSON.parse(readFileSync(join(root, "steam/build/electron-full.json"), "utf8"))).toMatchObject({
    compression: "store",
    nsis: { differentialPackage: false },
  });
});

it("refuses to package a release without compression", () => {
  const root = packagingFixture("full");
  const result = packageRenderer(root, "full", false, ["--uncompressed"], "", false, true);
  expect(result.status).toBe(2);
  expect(result.stderr).toContain("releases must be compressed");
  expect(existsSync(join(root, "steam/build"))).toBe(false);
});

it("forwards each selected platform to the native dependency check and packager", () => {
  const root = packagingFixture("full");
  writeFileSync(join(root, "steam/platforms.json"), JSON.stringify({ targets: ["linux", "mac"] }));
  const result = packageRenderer(root, "full");
  expect(result.status, result.stderr).toBe(0);
  const commands = result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(commands.slice(1, 3)).toEqual([
    ["scripts/ensure-steamworks.mjs", "--target", "linux-x64"],
    ["scripts/ensure-steamworks.mjs", "--target", `darwin-${process.arch}`],
  ]);
  expect(commands[3]).toEqual(expect.arrayContaining(["--linux", "--mac"]));
});

it.each(["--dr", "unexpected", "--dir=false"])(
  "rejects packaging argument %s before builds, writes or signing",
  (arg) => {
    const root = packagingFixture("full");
    const result = packageRenderer(root, "full", false, ["--build", arg]);
    expect(result.status).toBe(2);
    expect(result.stderr).toMatch(/Unknown option|Unexpected packaging arguments|does not take a value/u);
    expect(result.stdout).toBe("");
    expect(existsSync(join(root, "steam/build"))).toBe(false);
  },
);

it.each([
  ["build:desktop", true],
  ["check:bundle", true],
  ["check:bundle", false],
] as const)("stops packaging when %s fails (build: %s)", (script, build) => {
  const root = packagingFixture("full");
  const result = packageRenderer(root, "full", false, [...(build ? ["--build"] : []), "--dir"], script);
  expect(result.status, result.stderr).toBe(3);
  const commands = result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line).slice(1));
  expect(commands).toEqual(
    [
      ...(build ? ["sync:steam-appid", "build:desktop"] : []),
      ...(script === "check:bundle" ? ["check:bundle"] : []),
    ].map((name) => ["run", name]),
  );
  expect(existsSync(join(root, "steam/build"))).toBe(false);
});

it.skipIf(process.platform === "win32")("packages in isolated staging and promotes successful output", () => {
  const root = packagingFixture("full");
  rmSync(join(root, "release-desktop"), { recursive: true });
  const result = packageRenderer(root, "full", false, ["--dir"], "", true);
  expect(result.status, result.stderr).toBe(0);
  expect(readFileSync(join(root, "release-desktop/win-unpacked/generated"), "utf8")).toBe("package");
  const config = JSON.parse(readFileSync(join(root, "steam/build/electron-full.json"), "utf8"));
  expect(config.directories.output).toMatch(/^\.cache\/build-retention\/attempts\//u);
  expect(existsSync(join(root, config.directories.output))).toBe(false);
});

it.each([
  ["full", false],
  ["demo", true],
] as const)("packages the %s renderer as Windows x64", (edition, viaEnvironment) => {
  const root = packagingFixture(edition);
  const result = packageRenderer(root, edition, viaEnvironment);
  expect(result.status, result.stderr).toBe(0);
  const commands = result.stdout
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  expect(commands[0].slice(1)).toEqual(["run", "check:bundle"]);
  expect(commands[1]).toEqual(["scripts/ensure-steamworks.mjs", "--target", "win32-x64"]);
  const args = commands.find((command) => command.includes("--win"));
  expect(args).toEqual(expect.arrayContaining(["--win", "--dir", "--x64", "--publish", "never"]));
  const config = JSON.parse(readFileSync(join(root, "steam/build", `electron-${edition}.json`), "utf8"));
  expect(config.win.target).toEqual([{ target: "nsis", arch: ["x64"] }]);
  expect(config.files).toContain(`${edition === "demo" ? "dist-demo" : "dist"}/**/*`);
});

it.each([
  ['<script type="module" src="/assets/index.js"></script>', "must be relative"],
  ['<script type="module" src="./assets/missing.js"></script>', "missing"],
])("rejects an unusable renderer before writing config or invoking the builder", (html, error) => {
  const root = packagingFixture("full", html);
  const result = packageRenderer(root, "full");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain(error);
  expect(result.stdout).toBe("");
  expect(existsSync(join(root, "steam/build"))).toBe(false);
});

it("rejects missing public assets before writing config or invoking the builder", () => {
  const root = packagingFixture("full");
  rmSync(join(root, "dist/sounds/click.ogg"));
  const result = packageRenderer(root, "full");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("public asset is missing: sounds/click.ogg");
  expect(result.stdout).toBe("");
  expect(existsSync(join(root, "steam/build"))).toBe(false);
});
