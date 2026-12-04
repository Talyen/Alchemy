import type { ManifestEntry } from "./asset-manifest-cache.mjs";

export function resolveRootDir(importMetaUrl: string): string;

export function getManagedManifestPath(rootDir: string, managedKey: string): string;

export function resolvePipelinePaths(
  importMetaUrl: string,
  options: { managedKey: string },
): { rootDir: string; outputDir: string; manifestPath: string };

export function ensureOutputDir(outputDir: string, options?: { check?: boolean }): Promise<void>;
export function writeStagedOutput(
  outputPath: string,
  transform: (temporaryPath: string) => Promise<unknown>,
): Promise<void>;

export function runManifestPipeline(options: Record<string, unknown>): Promise<Record<string, unknown>>;

export function prepareSelectedAsset<Settings extends object>(
  asset: { source: string; target: string },
  settings: Settings,
  options: { outputDir: string; storedEntry?: ManifestEntry | undefined; check?: boolean; sourcePath?: string },
  transform: (sourcePath: string, temporaryPath: string, settings: Settings) => Promise<unknown>,
): Promise<{ fresh: boolean; entry: ManifestEntry }>;
export function runOptimizerCli(
  url: string,
  label: string,
  optimize: (options: { check: boolean }) => Promise<{ ok: boolean; error?: string }>,
): void;
