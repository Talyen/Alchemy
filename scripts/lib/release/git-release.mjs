// Shared git helpers for release and patch notes.
import { execFileSync } from "node:child_process";

const GIT_LOG_MAX_BUFFER = 16 * 1024 * 1024;

export const SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9]\d*|\d*[A-Za-z-][0-9A-Za-z-]*))*)?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;

export function assertValidSemver(version) {
  if (!SEMVER_RE.test(version)) throw new Error(`Invalid semantic version: ${version}`);
}

export function assertValidTag(tag) {
  if (tag === "HEAD") return;
  if (!SEMVER_RE.test(tag.startsWith("v") ? tag.slice(1) : tag)) {
    throw new Error(`Invalid tag revision: ${tag}`);
  }
}

function nearestVersionTag(root, revision) {
  try {
    const excludes = [];
    while (true) {
      const tag = execFileSync(
        "git", ["describe", "--tags", "--match", "v[0-9]*", ...excludes, "--abbrev=0", revision],
        { cwd: root, stdio: ["ignore", "pipe", "ignore"], encoding: "utf8" },
      ).trim();
      if (!tag || SEMVER_RE.test(tag.slice(1))) return tag || null;
      excludes.push("--exclude", tag);
    }
  } catch {
    return null;
  }
}

export function latestVersionTag(root) {
  return nearestVersionTag(root, "HEAD");
}

export function previousVersionTag(root, currentTag) {
  assertValidTag(currentTag);
  const normalized = currentTag.startsWith("v") ? currentTag : `v${currentTag}`;
  // Start before this release so reruns cannot select their own tag or a later release.
  return nearestVersionTag(root, `${normalized}^`);
}

export function resolvePatchNoteRange(root, releaseTag) {
  if (!releaseTag) {
    return { since: latestVersionTag(root), until: "HEAD" };
  }
  const current = releaseTag.startsWith("v") ? releaseTag : `v${releaseTag}`;
  assertValidTag(current);
  return { since: previousVersionTag(root, current), until: current };
}

export function getCommitsSinceTag(root, tag, options = {}) {
  const until = options.until ?? "HEAD";
  assertValidTag(until);
  if (tag) assertValidTag(tag);
  const range = tag ? `${tag}..${until}` : until;
  let output;
  try {
    output = execFileSync(
      "git",
      ["log", range, "--no-merges", "-z", "--format=%x00%s%x00%b", "--name-only", "--"],
      {
        cwd: root,
        stdio: ["ignore", "pipe", "ignore"],
        maxBuffer: GIT_LOG_MAX_BUFFER,
      },
    ).toString();
  } catch {
    return null;
  }

  // Each commit starts with an empty field. Git adds one newline before
  // its first path; NUL terminators keep quoted characters and whitespace unambiguous.
  const fields = output.split("\0");
  const commits = [];
  for (let i = 0; i < fields.length - 1;) {
    i++; // commit marker
    const subject = fields[i++];
    const body = fields[i++].trim();
    const files = [];
    while (fields[i]) {
      const file = fields[i++];
      files.push(files.length ? file : file.replace(/^\n/u, ""));
    }
    commits.push({ subject, body, files });
  }
  return commits;
}
