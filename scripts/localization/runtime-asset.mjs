import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "../..");
export const runtimeFile = path.join(root, ".cache/localization/runtime.json");
export const digestFile = "src/lib/localization/locales/runtime.sha256";

export function runtimeDigest(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

/** Reuse the compiled asset across processes only when its bytes match the reviewed revision. */
export function readRuntimeAsset() {
  const expected = fs.readFileSync(path.join(root, digestFile), "utf8").trim();
  try {
    const bytes = fs.readFileSync(runtimeFile);
    if (runtimeDigest(bytes) === expected) return bytes;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  execFileSync(process.execPath, [path.join(root, "scripts/localization.mjs"), "runtime"], { cwd: root });
  const rebuilt = fs.readFileSync(runtimeFile);
  if (runtimeDigest(rebuilt) !== expected) {
    throw new Error("The compiled localization differs from runtime.sha256. Run npm run i18n:extract to refresh it.");
  }
  return rebuilt;
}
