import { temporaryDirectories, runNode } from "../helpers/script-fixtures";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { resolveViteBin } from "../../scripts/lib/command-invocation.mjs";

import { parsePerformanceArgs } from "../../scripts/run-performance.mjs";
import { isolatedTestResources } from "../helpers/isolated-test-resources";

const ROOT = path.resolve(import.meta.dirname, "../..");

function fixture() {
  const directory = fs.realpathSync(createTemporaryDirectory("alchemy-cli-orchestration-"));

  return directory;
}

// Probe CLI orchestration without starting simulations, downloads, builds, or browser tests.
function probe(script: string, args: string[], cwd: string, interception: string) {
  const filename = path.join(ROOT, "scripts", script);
  return runNode(
    [
      "--input-type=module",
      "-e",
      `import cp from 'node:child_process';
       import fs from 'node:fs';
       import { syncBuiltinESMExports } from 'node:module';
       ${interception}
       syncBuiltinESMExports();
       process.argv = ${JSON.stringify([process.execPath, filename, ...args])};
       try { await import(${JSON.stringify(pathToFileURL(filename).href)}); }
       catch (error) { console.error(error.message); process.exitCode = 1; }`,
    ],
    { cwd, timeout: 10_000 },
  );
}

const createTemporaryDirectory = temporaryDirectories();

describe("CLI launch paths", () => {
  it("keeps discovery seeds fresh by default and preserves explicit uint32 replay seeds", () => {
    expect(parsePerformanceArgs([]).seed).toBeNull();
    expect(parsePerformanceArgs(["--suite", "seeded", "--seed", "0"]).seed).toBe(0);
    expect(parsePerformanceArgs(["--seed", "4294967295"]).seed).toBe(0xffffffff);
    expect(() => parsePerformanceArgs(["--seed", "4294967296"])).toThrow(/uint32/);
  });

  it("verifies desktop artifacts from the checkout when called from another directory", () => {
    const result = probe(
      "verify-desktop-package.mjs",
      [],
      fixture(),
      `process.env.ALCHEMY_EDITION = 'full';
       const originalReaddir = fs.readdirSync;
       fs.readdirSync = (directory, ...args) => {
         if (String(directory) === ${JSON.stringify(path.join(ROOT, "release-desktop"))}) throw new Error('package lookup: ' + directory);
         return originalReaddir(directory, ...args);
       };`,
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`package lookup: ${path.join(ROOT, "release-desktop")}`);
  });

  it.each([
    ["run-local-tests.mjs", []],
    ["run-ship-unit.mjs", ["--live"]],
    ["build-verified.mjs", ["--help", "--live"]],
    ["run-prettier.mjs", ["--write"]],
    ["play-demo.mjs", []],
    ["run-interactions.mjs", []],
    ["run-interactions.mjs", ["--family", "battle", "--seed", "12"]],
    ["run-interactions.mjs", ["--family", "navigation", "--seed", "12"]],
  ] as const)("%s launches against the checkout from another directory", (script, args) => {
    // Isolate the lane too: this probe inspects launch options while the parent
    // unit runner holds the real lane. No nested test or build process starts.
    const result = probe(
      script,
      [...args],
      fixture(),
      `${isolatedTestResources}
       cp.spawn = cp.spawnSync = (_command, args, options) => {
         console.log('PROBE ' + JSON.stringify({cwd: options.cwd, args}));
         throw new Error('subprocess intercepted');
       };`,
    );
    expect(result.stderr).toContain("subprocess intercepted");
    const line = result.stdout.split("\n").find((line) => line.startsWith("PROBE "));
    expect(line).toBeDefined();
    const child = JSON.parse(line!.slice(6));
    expect(child.cwd).toBe(ROOT);
    if (script === "build-verified.mjs") expect(child.args[0]).toBe(resolveViteBin());
    if (script === "run-interactions.mjs" && args.length > 0) {
      const selectedFile = child.args[3];
      expect(selectedFile).toMatch(/\.test\.tsx?$/);
      expect(fs.statSync(path.join(ROOT, selectedFile)).isFile()).toBe(true);
    }
  });

  it("routes profiling browsers through the shared test lane", () => {
    const directory = fixture();
    const result = probe(
      "run-performance.mjs",
      ["--skip-build", "--scenario", "startup-first-use", "--live"],
      directory,
      `const originalExists = fs.existsSync;
       fs.existsSync = (file) => String(file) === ${JSON.stringify(path.join(ROOT, "dist/index.html"))} || originalExists(file);
       const originalMkdir = fs.mkdirSync;
       fs.mkdirSync = (file, options) => originalMkdir(String(file).replace(${JSON.stringify(path.join(ROOT, "reports/performance"))}, ${JSON.stringify(path.join(directory, "performance"))}), options);
       cp.spawn = cp.spawnSync = (_command, args, options) => {
         console.log('PROBE ' + JSON.stringify({cwd: options.cwd, args}));
         throw new Error('subprocess intercepted');
       };`,
    );
    expect(result.stderr).toContain("subprocess intercepted");
    const line = result.stdout.split("\n").find((line) => line.startsWith("PROBE "));
    expect(line).toBeDefined();
    const child = JSON.parse(line!.slice(6));
    expect(child.cwd).toBe(ROOT);
    expect(child.args.slice(0, 5)).toEqual([
      "scripts/run-compact.mjs",
      "playwright",
      "test",
      "--config",
      "playwright.performance.config.ts",
    ]);
  });

  it("labels replay with its saved seed without generating a new discovery case", () => {
    const directory = fixture();
    const replayFile = path.join(directory, "replay.json");
    fs.writeFileSync(replayFile, JSON.stringify({ version: 1, scenario: "seeded-discovery", seed: 24 }));
    const result = probe(
      "run-performance.mjs",
      ["--skip-build", "--replay", replayFile, "--live"],
      directory,
      `const originalExists = fs.existsSync;
       fs.existsSync = (file) => String(file) === ${JSON.stringify(path.join(ROOT, "dist/index.html"))} || originalExists(file);
       const originalMkdir = fs.mkdirSync;
       fs.mkdirSync = (file, options) => originalMkdir(String(file).replace(${JSON.stringify(path.join(ROOT, "reports/performance"))}, ${JSON.stringify(path.join(directory, "performance"))}), options);
       const originalWrite = fs.writeFileSync;
       fs.writeFileSync = (file, ...args) => originalWrite(String(file).replace(${JSON.stringify(path.join(ROOT, "reports/performance"))}, ${JSON.stringify(path.join(directory, "performance"))}), ...args);
       cp.spawn = cp.spawnSync = (_command, args) => { console.log('LAUNCH ' + JSON.stringify(args)); throw new Error('subprocess intercepted'); };`,
    );
    expect(result.stderr).toContain("subprocess intercepted");
    expect(result.stdout).toContain("Replay case: seeded-discovery seed=24");
    expect(result.stdout).not.toContain("Discovery seed:");
    expect(result.stdout).toContain("playwright.performance.config.ts");
    expect(result.stdout).not.toContain("prepare-performance-cases.mjs");
  });

  it.each(["run-playthrough.mjs", "prepare-performance-cases.mjs"])(
    "%s resolves its worker and input files independently of the caller directory",
    (script) => {
      const directory = fixture();
      const args =
        script === "run-playthrough.mjs" ? ["--out", "output", "--seeds", "42"] : ["output", "campaign-early"];
      const result = probe(
        script,
        args,
        directory,
        `cp.spawn = (command, args, options) => {
           console.log(JSON.stringify({cwd: options.cwd, detached: options.detached, input: args[1], request: JSON.parse(fs.readFileSync(args[1], 'utf8'))}));
           throw new Error('worker intercepted');
         };`,
      );
      expect(result.stderr).toContain("worker intercepted");
      const worker = JSON.parse(result.stdout.trim());
      expect(worker.cwd).toBe(ROOT);
      expect(worker.detached).toBe(process.platform !== "win32");
      expect(worker.input.startsWith(path.join(directory, "output") + path.sep)).toBe(true);
      expect(worker.request.config.seed).toBe(42);
      if (script === "run-playthrough.mjs") {
        const head = spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout.trim();
        expect(worker.request.codeIdentity.head).toBe(head);
        expect(worker.request.config.brewing).toBe("on");
      }
    },
  );
});

describe("CLI validation before side effects", () => {
  it.each(["dist-desktop.mjs", "verify-desktop-package.mjs", "steam-upload.mjs", "sync-steam-appid.mjs"])(
    "%s help needs no package or release credentials",
    (script) => {
      const result = probe(
        script,
        script === "dist-desktop.mjs" ? ["--build", "--help"] : ["--help"],
        fixture(),
        `fs.writeFileSync = fs.mkdirSync = cp.spawn = cp.spawnSync = () => { throw new Error('unexpected side effect'); };`,
      );
      expect(result.status, result.stderr).toBe(0);
      expect(result.stdout).toContain("Usage:");
    },
  );

  it.each([
    ["build-verified.mjs", ["--desktop", "--mode", "production"], "Conflicting build modes"],
    ["build-verified.mjs", ["--mode"], "requires a value"],
    ["dist-desktop.mjs", ["--biuld"], "Unknown option"],
    ["verify-desktop-package.mjs", ["extra"], "Unexpected"],
  ] as const)("%s rejects invalid arguments before acquiring the artifact lock", (script, args, message) => {
    const result = probe(
      script,
      [...args],
      fixture(),
      `
      const { default: net } = await import("node:net");
      net.createServer = () => { throw new Error("unexpected artifact lock"); };
    `,
    );
    expect(result.status, result.stderr).toBe(2);
    expect(result.stderr).toContain(message);
  });

  it("rejects unsupported icon generation arguments before reading sources or writing icons", () => {
    const result = probe(
      "generate-icons.mjs",
      ["--check"],
      fixture(),
      `fs.promises.readFile = fs.promises.writeFile = fs.promises.open = () => { throw new Error('unexpected asset I/O'); };`,
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Unknown option: --check");
    expect(result.stderr).not.toContain("unexpected asset I/O");
  });

  it("honors --skip-build when the profiling renderer is missing", () => {
    const result = probe(
      "run-performance.mjs",
      ["--skip-build", "--scenario", "startup-first-use"],
      fixture(),
      `const originalExists = fs.existsSync;
       fs.existsSync = (file) => String(file) === ${JSON.stringify(path.join(ROOT, "dist/index.html"))} ? false : originalExists(file);
       cp.spawn = () => { throw new Error('unexpected subprocess'); };
       cp.spawnSync = (command, args) => {
         if (command === 'python3' && args.includes('--prune') && args.includes('--environment'))
           return { status: 0, stdout: '{"removed":false}' };
         throw new Error('unexpected subprocess');
       };`,
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("--skip-build requires an existing renderer");
    expect(result.stderr).not.toContain("unexpected subprocess");
    expect(result.stdout).not.toContain("Building production renderer");
  });

  it.each([null, {}, { version: 2, scenario: "campaign-early" }, { version: 1, scenario: "unknown" }])(
    "rejects an invalid profiling replay before Electron setup or building: %j",
    (replay) => {
      const directory = fixture();
      fs.writeFileSync(path.join(directory, "replay.json"), JSON.stringify(replay));
      const result = probe(
        "run-performance.mjs",
        ["--replay", "replay.json", "--electron"],
        directory,
        `cp.spawn = () => { throw new Error('unexpected subprocess'); };
         cp.spawnSync = (command, args) => {
           if (command === 'python3' && args.includes('--prune') && args.includes('--environment'))
             return { status: 0, stdout: '{"removed":false}' };
           throw new Error('unexpected subprocess');
         };`,
      );
      expect(result.status).toBe(2);
      expect(result.stderr).toContain("Invalid replay bundle");
      expect(result.stderr).not.toContain("unexpected subprocess");
      expect(result.stdout).not.toContain("Ensuring Electron");
    },
  );

  it.each([{ args: ["--replay", "replay.json"] }, { args: ["--suite", "synthetic"] }, { args: ["--seed", "42"] }])(
    "rejects profiling options that comparison would silently ignore: $args",
    ({ args }) => {
      expect(() => parsePerformanceArgs(["--compare", "before", "after", ...args])).toThrow(
        "--compare cannot be combined with profiling options",
      );
    },
  );

  it("rejects unknown Git safety setup options even alongside --repo before modifying .envrc", () => {
    const directory = fixture();
    fs.mkdirSync(path.join(directory, "scripts"));
    fs.copyFileSync(
      path.join(ROOT, "scripts/setup-git-safety.mjs"),
      path.join(directory, "scripts/setup-git-safety.mjs"),
    );
    const envrc = path.join(directory, ".envrc");
    fs.writeFileSync(envrc, "existing configuration\n");
    const result = runNode([path.join(directory, "scripts/setup-git-safety.mjs"), "--repo", "--bogus"], {
      cwd: directory,
    });
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("Unknown option");
    expect(fs.readFileSync(envrc, "utf8")).toBe("existing configuration\n");
  });
});

describe("CLI evidence preservation", () => {
  it("rejects a bare playthrough option before replacing evidence for the default seed", () => {
    const directory = fixture();
    const evidence = path.join(directory, "career-0-1.json");
    fs.writeFileSync(evidence, "previous run");
    const result = probe(
      "run-playthrough.mjs",
      ["--out", directory, "seeds", "42"],
      directory,
      `cp.spawn = () => { throw new Error("unexpected worker launch"); };`,
    );
    expect(result.status).toBe(2);
    expect(result.stderr).toContain("seeds");
    expect(fs.readFileSync(evidence, "utf8")).toBe("previous run");
  });

  it("reports every interrupted seed and recovers only the recorded journal prefix", () => {
    const directory = fixture();
    const attempt = { step: 0, action: { kind: "rest" }, before: "before" };
    const settled = { ...attempt, after: "after" };
    const pending = { ...attempt, step: 1 };
    const journal = [attempt, settled, pending].map((entry) => JSON.stringify(entry));
    journal.push('{"step":', JSON.stringify({ ...attempt, step: 2 }));
    const result = probe(
      "run-playthrough.mjs",
      ["--out", directory, "--seeds", "42,43"],
      directory,
      `const spawn = cp.spawn;
       cp.spawn = (command, args, options) => {
         if (args[0] !== 'scripts/run-playthrough-worker.mjs') return spawn(command, args, options);
         const [, input, output, journal] = args;
         const { config } = JSON.parse(fs.readFileSync(input, 'utf8'));
         if (config.seed === 42) {
           fs.writeFileSync(output + '.start', '{"version":');
         } else {
           fs.writeFileSync(output + '.start', JSON.stringify({ version: 1, config, runtimeInputs: { clock: 123 } }));
           fs.writeFileSync(journal, ${JSON.stringify(journal.join("\n"))});
         }
         return spawn(command, ['-e', 'process.exitCode = 1'], options);
       };`,
    );
    expect(result.status).toBe(1);
    expect(result.stdout, result.stderr).toContain("Careers: 0/2 completed");
    const replayHints = result.stderr.split("\n").filter((line) => line.startsWith("Replay:"));
    expect(replayHints).toEqual([
      `Replay: npm run balance:playthrough:replay -- --bundle ${path.join(directory, "career-1-43.json")}`,
    ]);
    const report = JSON.parse(fs.readFileSync(path.join(directory, "playthrough.json"), "utf8"));
    expect(report.incomplete).toBe(2);
    expect(report.results[0]).toMatchObject({ config: { seed: 42 }, status: "incomplete", journal: [] });
    expect(report.results[1]).toMatchObject({ config: { seed: 43 }, runtimeInputs: { clock: 123 } });
    expect(report.results[1].journal).toEqual([settled, pending]);
  });

  it("reads one starting save for a batch of seeds", () => {
    const directory = fixture();
    const save = path.join(directory, "save.json");
    fs.writeFileSync(save, '{"example":"starting save"}');
    const result = probe(
      "run-playthrough.mjs",
      ["--out", directory, "--seeds", "42,43", "--save", save],
      directory,
      `const read = fs.readFileSync;
       let saveReads = 0;
       fs.readFileSync = (file, ...args) => {
         if (file === ${JSON.stringify(save)}) saveReads++;
         return read(file, ...args);
       };
       const spawn = cp.spawn;
       let workers = 0;
       cp.spawn = (command, _args, options) => {
         if (++workers === 1) return spawn(command, ["-e", "process.exitCode = 1"], options);
         console.log("Save reads: " + saveReads);
         throw new Error("worker intercepted");
       };`,
    );
    expect(result.stderr).toContain("worker intercepted");
    expect(result.stdout).toContain("Save reads: 1\n");
    for (const [index, seed] of [42, 43].entries()) {
      const request = JSON.parse(fs.readFileSync(path.join(directory, `career-${index}-${seed}.input.json`), "utf8"));
      expect(request.config).toMatchObject({ seed, initialSave: { example: "starting save" } });
    }
  });

  it("validates the entire seed manifest and timeout before replacing playthrough evidence", () => {
    const directory = fixture();
    const output = path.join(directory, "output");
    fs.mkdirSync(output);
    const evidence = path.join(output, "career-0-42.json");
    fs.writeFileSync(evidence, "existing replay evidence");
    const manifest = path.join(directory, "manifest.json");
    fs.writeFileSync(manifest, JSON.stringify({ manifest: [{ seed: 42 }, { seed: "../../escaped" }] }));
    for (const args of [
      ["--manifest", manifest],
      ["--seeds", "42", "--timeout", "0"],
      ["--brewing", "unknown"],
      ["--comparison", "brewing"],
    ]) {
      const result = probe(
        "run-playthrough.mjs",
        ["--out", output, ...args],
        directory,
        `cp.spawn = () => { throw new Error('unexpected worker launch'); };`,
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toMatch(/Seed must be|--timeout must be|--brewing must be|Brewing comparison requires/);
      expect(fs.readdirSync(output)).toEqual(["career-0-42.json"]);
      expect(fs.readFileSync(evidence, "utf8")).toBe("existing replay evidence");
    }
  });

  it.each(["output", "checkpoint"])("refuses to publish a performance case from an old worker %s", (missing) => {
    const directory = fixture();
    const workDir = path.join(directory, "case-generation/campaign-early");
    fs.mkdirSync(workDir, { recursive: true });
    for (const name of ["discovery", "checkpoint"]) {
      fs.writeFileSync(
        path.join(workDir, `${name}.json`),
        JSON.stringify({ status: "completed", telemetry: { battleSnapshots: [{ stage: "start", step: 1 }] } }),
      );
      fs.writeFileSync(
        path.join(workDir, `${name}.json.checkpoint`),
        JSON.stringify({ bytes: JSON.stringify({ activeRun: { runDeck: [] } }) }),
      );
    }
    const result = probe(
      "prepare-performance-cases.mjs",
      [directory, "campaign-early"],
      directory,
      `const { EventEmitter } = await import('node:events');
         cp.spawn = (command, args, options) => {
           if (${JSON.stringify(missing)} !== 'output' || args[2].endsWith('discovery.json'))
             fs.writeFileSync(args[2], JSON.stringify({status: 'completed', telemetry: {battleSnapshots: [{stage: 'start', step: 1}]}}));
           const child = new EventEmitter();
           queueMicrotask(() => child.emit('close', 0));
           return child;
         };`,
    );
    expect(result.status, result.stdout).toBe(1);
    expect(result.stderr).toContain("ENOENT");
    expect(fs.existsSync(path.join(directory, "campaign-early.case.json"))).toBe(false);
  });
});
