import { spawnSync } from "node:child_process";
import { lstatSync } from "node:fs";
import path from "node:path";

export const REPO_ROOT = path.resolve(import.meta.dirname, "../..");

// Verification must see new files even when Git's filesystem caches are stale.
// Command-local overrides leave the user's persistent Git configuration intact.
export const UNCACHED_GIT_OPTIONS = Object.freeze(["-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false"]);

/**
 * Single git-spawn owner for script tooling: every call runs above the
 * checkout with stale-cache overrides unless opted out, so file inventories
 * cannot disagree between helpers. Returns the raw spawn result; callers keep
 * their own status handling. (git-safety-guard.mjs cannot use this — it must
 * exec the real git binary past its own shim, with the caller's cwd/options.
 * release-runner.mjs keeps commandInvocation + execFileSync so its
 * inherit/JSON flows stay mockable in unit tests.)
 */
export function runGit(rootDir, args, { uncached = true, stdio } = {}) {
  return spawnSync("git", [...(uncached ? UNCACHED_GIT_OPTIONS : []), ...args], {
    cwd: rootDir,
    encoding: "utf8",
    // Keep stderr piped: listRepositoryFiles + resolvePushPaths surface it in
    // their throw messages, and callers rely on result.stderr being a string.
    stdio: stdio ?? ["ignore", "pipe", "pipe"],
    maxBuffer: 16 * 1024 * 1024,
  });
}

/** Read both Git status columns and both names of renames/copies without refreshing the index. */
export function readGitStatus(rootDir) {
  const result = runGit(rootDir, ["--no-optional-locks", "status", "--porcelain=v1", "-z", "--untracked-files=all"]);
  if (result.status !== 0) throw new Error(`Could not inspect Git status: ${result.error?.message ?? result.stderr}`);
  const fields = result.stdout.split("\0");
  const entries = [];
  for (let index = 0; index < fields.length; index++) {
    const field = fields[index];
    if (!field) continue;
    const status = field.slice(0, 2);
    const file = field.slice(3);
    const from = /[RC]/u.test(status) ? fields[++index] : undefined;
    entries.push({ status, file, from });
  }
  return entries;
}

/**
 * Single repo-relative path owner. Resolves `file` against `rootDir` with
 * forward slashes; the root itself maps to `"."`. Outside paths throw unless
 * `onOutside` is `"keep-relative"` (pass through for membership tests) or
 * `"basename"` (diagnostics that must always render something short).
 */
export function toRepoRelative(rootDir, file, { onOutside = "throw" } = {}) {
  const relative = path
    .relative(rootDir, path.resolve(rootDir, String(file).replaceAll("\\", "/")))
    .replaceAll(path.sep, "/");
  const outside = relative === ".." || relative.startsWith("../") || path.isAbsolute(relative);
  if (!outside) return relative || ".";
  if (onOutside === "keep-relative") return relative;
  if (onOutside === "basename") return path.basename(String(file));
  throw new Error(`Path is outside repository: ${file}`);
}

/** List tracked + untracked repository files via Git's inventory. Throws on Git failure. */
export function listRepositoryFiles(rootDir) {
  const result = runGit(rootDir, ["ls-files", "--cached", "--others", "--exclude-standard", "-z"]);
  if (result.status !== 0)
    throw new Error(`Could not list repository files: ${result.error?.message ?? result.stderr}`);
  return [...new Set(result.stdout.split("\0").filter(Boolean))].sort();
}

function isExistingDirectory(filePath) {
  try {
    return lstatSync(filePath, { throwIfNoEntry: false })?.isDirectory() ?? false;
  } catch (error) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOTDIR") return false;
    throw error;
  }
}

/** Expand directories from Git's inventory, retaining deleted files for risk selection. */
export function expandRepositoryPaths(rootDir, paths) {
  let inventory;
  const selected = new Set();
  for (const file of paths) {
    const relative = toRepoRelative(rootDir, file);
    if (!isExistingDirectory(path.resolve(rootDir, relative))) {
      selected.add(relative);
      continue;
    }
    if (!inventory) {
      try {
        inventory = listRepositoryFiles(rootDir);
      } catch (error) {
        throw new Error(
          `Could not expand directory selection ${file}: ${error instanceof Error ? error.message : String(error)}`,
          {
            cause: error,
          },
        );
      }
    }
    const files = inventory.filter((entry) => relative === "." || entry.startsWith(`${relative}/`));
    if (!files.length) throw new Error(`Directory contains no repository files: ${file}`);
    for (const entry of files) selected.add(entry);
  }
  return [...selected];
}
