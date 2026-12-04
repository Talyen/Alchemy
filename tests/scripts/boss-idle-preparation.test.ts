import { mkdtempSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeEach, expect, it } from "vitest";
import { assetPipelineFixture } from "../helpers/asset-pipeline-mock";
import { bossIdleAssets, bossIdleMasters } from "../../scripts/assets/boss-idle-assets.mjs";
import {
  ASSET_SCHEMA_VERSION,
  bossIdleTransformSettings,
  MANIFEST_BASENAME,
} from "../../scripts/assets/asset-constants.mjs";
import {
  resolveSourceHash,
  selectionHash,
  withOutputHash,
  writeManifestIfChanged,
  type ManifestEntry,
} from "../../scripts/assets/asset-manifest-cache.mjs";

assetPipelineFixture.root = mkdtempSync(path.join(tmpdir(), "alchemy-boss-checkpoint-"));
const { optimizeBossIdles } = await import("../../scripts/optimize-boss-idles.mjs");
const sources = path.join(assetPipelineFixture.root, "assets/sources");
const outputs = path.join(assetPipelineFixture.root, "src/assets/boss-idles");
const manifest = path.join(outputs, MANIFEST_BASENAME);
const boss = "forge-golem";
const selected = bossIdleAssets.find((asset) => asset.target.startsWith(boss + "-idle-"))!;
let entries: Record<string, ManifestEntry>;

beforeEach(async () => {
  await rm(outputs, { recursive: true, force: true });
  await mkdir(outputs, { recursive: true });
  for (const master of bossIdleMasters) {
    const file = path.join(sources, master.source);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, master.source);
  }
  entries = {};
  for (const asset of bossIdleAssets) {
    const output = path.join(outputs, asset.target);
    await writeFile(output, asset.target);
    const settings = bossIdleTransformSettings(asset);
    const source = await resolveSourceHash(path.join(sources, asset.source), settings, ASSET_SCHEMA_VERSION);
    entries[asset.target] = {
      ...(await withOutputHash(source, output)),
      selectionHash: selectionHash(asset, settings),
    };
  }
  await writeManifestIfChanged(manifest, entries);
});
afterAll(() => rm(assetPipelineFixture.root, { recursive: true, force: true }));

it("leaves unrelated clips and receipt entries for full-library cleanup", async () => {
  const other = "retired-boss-idle-1.mp4";
  const file = path.join(outputs, other);
  await writeFile(file, "unrelated clip");
  entries[other] = entries[selected.target]!;
  await writeManifestIfChanged(manifest, entries);
  const before = await readFile(manifest, "utf8");
  await optimizeBossIdles({ boss });
  expect(await readFile(file, "utf8")).toBe("unrelated clip");
  expect(await readFile(manifest, "utf8")).toBe(before);
  await expect(optimizeBossIdles({ boss, check: true })).resolves.toMatchObject({ ok: true });
  await expect(optimizeBossIdles({ check: true })).rejects.toThrow();
  await optimizeBossIdles();
  await expect(readFile(file)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(optimizeBossIdles({ check: true })).resolves.toMatchObject({ ok: true });
});

it("detects and repairs a stale selection fingerprint without re-encoding current clips", async () => {
  const current = await readFile(manifest, "utf8");
  entries[selected.target]!.selectionHash = "stale";
  await writeManifestIfChanged(manifest, entries);
  const stale = await readFile(manifest, "utf8");
  await expect(optimizeBossIdles({ boss, check: true })).rejects.toThrow(/selection/i);
  expect(await readFile(manifest, "utf8")).toBe(stale);
  await optimizeBossIdles({ boss });
  expect(await readFile(manifest, "utf8")).toBe(current);
  expect(await readFile(path.join(outputs, selected.target), "utf8")).toBe(selected.target);
});
