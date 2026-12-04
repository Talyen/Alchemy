import { temporaryDirectories } from "../helpers/script-fixtures";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

import {
  ensureOutputDir,
  getManagedManifestPath,
  resolvePipelinePaths,
  resolveRootDir,
  runManifestPipeline,
  writeStagedOutput,
} from "../../scripts/assets/asset-pipeline-runner.mjs";

const makeTempDir = temporaryDirectories("alchemy-runner-");

describe("resolvePipelinePaths", () => {
  it("derives matching output and manifest paths per pipeline", () => {
    const url = new URL("file:///repo/scripts/optimize-assets.mjs").href;
    expect(resolvePipelinePaths(url, { managedKey: "art" })).toEqual({
      rootDir: path.resolve("/repo"),
      outputDir: path.join(path.resolve("/repo"), "src/assets/optimized"),
      manifestPath: path.join(path.resolve("/repo"), "src/assets/optimized", ".asset-hashes.json"),
    });
    const sounds = resolvePipelinePaths(url, {
      managedKey: "sounds",
    });
    expect(sounds.outputDir).toBe(path.join(path.resolve("/repo"), "public/sounds"));
    expect(sounds.manifestPath).toBe(getManagedManifestPath(path.resolve("/repo"), "sounds"));
    const music = resolvePipelinePaths(url, { managedKey: "music" });
    expect(music.outputDir).toBe(path.join(path.resolve("/repo"), "public/Music"));
  });

  it("resolves the repository root from a module URL", () => {
    expect(resolveRootDir(new URL("file:///repo/scripts/optimize-music.mjs").href)).toBe(path.resolve("/repo"));
  });
});

it("ensureOutputDir creates the directory for mutating runs but never in check mode", async () => {
  const dir = makeTempDir();
  const created = path.join(dir, "nested", "out");
  await ensureOutputDir(created);
  expect((await readdir(path.join(dir, "nested"))).sort()).toEqual(["out"]);
  const untouched = path.join(dir, "check-only");
  await expect(ensureOutputDir(untouched, { check: true })).resolves.toBeUndefined();
  await expect(readdir(untouched)).rejects.toMatchObject({ code: "ENOENT" });
});

it("keeps the published output readable while a replacement is being encoded", async () => {
  const dir = makeTempDir();
  const output = path.join(dir, "clip.mp3");
  await writeFile(output, "previous");
  await writeStagedOutput(output, async (staged) => {
    expect(path.extname(staged)).toBe(".mp3");
    await writeFile(staged, "replacement");
    expect(await readFile(output, "utf8")).toBe("previous");
  });
  expect(await readFile(output, "utf8")).toBe("replacement");
  expect(await readdir(dir)).toEqual(["clip.mp3"]);
});

describe("runManifestPipeline", () => {
  it("publishes the manifest and sweeps orphans with the shared manifest name", async () => {
    const dir = makeTempDir();
    const outputDir = path.join(dir, "out");
    await mkdir(outputDir, { recursive: true });
    const manifestPath = path.join(outputDir, ".asset-hashes.json");
    await writeFile(path.join(outputDir, "stale.txt"), "stale");
    vi.spyOn(console, "log").mockImplementation(() => {});
    const result = await runManifestPipeline({
      entries: [{ target: "a.txt" }],
      manifestPath,
      outputDir,
      label: "test file",
      processEntry: async (entry: { target: string }) => {
        await writeFile(path.join(outputDir, entry.target), "a");
        return { message: "wrote", entry: { hash: "h", outputHash: "o" } };
      },
      check: false,
      skipLabel: "test manifest write and orphan sweep",
    });
    expect(result.ok).toBe(true);
    expect(JSON.parse(await readFile(manifestPath, "utf8"))).toEqual({ "a.txt": { hash: "h", outputHash: "o" } });
    await expect(readdir(outputDir).then((names) => names.sort())).resolves.toEqual([".asset-hashes.json", "a.txt"]);
  });

  it("holds publication for commit:false callers and still reports failures", async () => {
    const dir = makeTempDir();
    const outputDir = path.join(dir, "out");
    await mkdir(outputDir, { recursive: true });
    const manifestPath = path.join(outputDir, ".asset-hashes.json");
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await runManifestPipeline({
      entries: [{ target: "bad.txt" }, { target: "good.txt" }],
      manifestPath,
      outputDir,
      label: "test file",
      processEntry: async (entry: { target: string }) => {
        if (entry.target === "bad.txt") throw new Error("boom");
        return { message: "ok", entry: { hash: "h" } };
      },
      check: false,
      skipLabel: "later manifest write",
      commit: false,
    });
    expect(result.ok).toBe(false);
    expect(result.previousManifest).toEqual({});
    expect(result.nextManifest).toEqual({ "good.txt": { hash: "h" } });
    await expect(readdir(outputDir).then((names) => names.sort())).resolves.toEqual([]);
  });
});
