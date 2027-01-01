import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export const UNFINISHED_GIT_STATES = [
  "MERGE_HEAD",
  "CHERRY_PICK_HEAD",
  "REVERT_HEAD",
  "BISECT_START",
  "rebase-merge",
  "rebase-apply",
];

function git(cwd, args) {
  return spawnSync("git", ["-c", "core.untrackedCache=false", "-c", "core.fsmonitor=false", ...args], {
    cwd,
    encoding: "utf8",
  });
}

function read(cwd, args) {
  const result = git(cwd, args);
  if (result.status !== 0) throw new Error(result.stderr?.trim() || `git ${args[0]} failed`);
  return result.stdout.trim();
}

/**
 * Fast-forward the original workspace to main when nothing there could be lost.
 * Returns null when main lives in the workspace itself or it is already current.
 */
export function syncWorkspace(root) {
  try {
    const branch = read(root, ["branch", "--show-current"]);
    if (branch === "main") return null;
    const main = read(root, ["rev-parse", "main"]);
    if (read(root, ["rev-parse", "HEAD"]) === main) return null;
    const skip = (reason) => ({ updated: false, message: `Main folder not updated: ${reason}. ${root}` });
    if (!/^workspace\/main(?:-\d+)?$/u.test(branch)) return skip(`it is on ${branch || "a detached commit"}`);
    for (const marker of UNFINISHED_GIT_STATES) {
      if (fs.existsSync(path.resolve(root, read(root, ["rev-parse", "--git-path", marker]))))
        return skip("a Git operation is unfinished there");
    }
    if (read(root, ["status", "--porcelain", "--untracked-files=all"])) return skip("it has uncommitted changes");
    const contained = git(root, ["merge-base", "--is-ancestor", "HEAD", "main"]);
    if (contained.status === 1) return skip(`${branch} has commits that are not on main`);
    if (contained.status !== 0) throw new Error(contained.stderr?.trim() || "cannot compare it with main");
    // Git otherwise replaces ignored local files, such as credentials, without asking.
    read(root, ["merge", "--ff-only", "--no-overwrite-ignore", main]);
    return { updated: true, message: `Main folder updated to main at ${main}: ${root}` };
  } catch (error) {
    return { updated: false, message: `Main folder not updated: ${error.message}. ${root}` };
  }
}

/** Compare the shared installed packages with the lockfile committed on main. */
export function stalePackages(root) {
  let installed;
  try {
    installed = JSON.parse(fs.readFileSync(path.join(root, "node_modules/.package-lock.json"), "utf8")).packages;
  } catch {
    return [];
  }
  const shown = spawnSync("git", ["show", "main:package-lock.json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (shown.status !== 0 || !installed) return [];
  const stale = [];
  for (const [location, wanted] of Object.entries(JSON.parse(shown.stdout).packages ?? {})) {
    if (!location || wanted.link) continue;
    const current = installed[location];
    // npm leaves out optional packages built for other platforms.
    if (!current && wanted.optional) continue;
    if (current?.version !== wanted.version)
      stale.push(
        `${location.replace(/^.*node_modules\//u, "")} ${current?.version ?? "missing"} (main: ${wanted.version})`,
      );
  }
  return stale;
}

export function packageWarning(root) {
  const stale = stalePackages(root);
  if (!stale.length) return null;
  const sameLock = git(root, ["diff", "--quiet", "main", "--", "package-lock.json"]).status === 0;
  return [
    `Warning: installed packages shared by every worktree do not match main (${stale.length}):`,
    ...stale.slice(0, 5).map((entry) => `  ${entry}`),
    ...(stale.length > 5 ? [`  and ${stale.length - 5} more`] : []),
    sameLock
      ? `When no other session is running checks, run npm ci in ${root}`
      : `First update ${root} to main, then run npm ci there when no other session is running checks.`,
  ].join("\n");
}

/** Advisory only: nothing here may fail the command that calls it. */
export function reportPackages(root) {
  try {
    const warning = packageWarning(root);
    if (warning) console.warn(warning);
  } catch (error) {
    console.warn(`Installed package check skipped: ${error.message}`);
  }
}
