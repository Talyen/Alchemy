import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

const day = 86_400_000;
export const RETENTION_BATCH_LIMIT = 64;

function minimumRunAge(status, overBudget) {
  return status === "passed" || overBudget ? day : 3 * day;
}

function referencedRunIds(artifacts) {
  return new Set(
    artifacts.flatMap((artifact) => {
      const match = /^reports\/runs\/([^/]+)(?:\/|$)/u.exec(artifact.path ?? "");
      return match ? [match[1]] : [];
    }),
  );
}

// These are caller-owned even when accidentally written into a diagnostic run.
const protectedOutput = (relative) =>
  /(?:^|\/)(?:sources?|originals?|art|assets?|saves?|backups?|finals?|masters?|trailers?)(?:\/|$)/iu.test(relative) ||
  /\.(?:sqlite(?:-wal|-shm)?|save|db|mp4|mov|mkv|ipa|xcarchive|patch|diff|swift|tsx?|jsx?|mjs)$/iu.test(relative) ||
  /(?:^|\/)(?:\.retention-(?:keep|distributed)|[^/]*\.lock)(?:\/|$)/u.test(relative);
const legacyToolPaths = [".cache/lyrics/venv", ".cache/font-tools", "reports/boss-lyrics/venv"];

function legacyToolEnvironments(rootDir) {
  return legacyToolPaths.flatMap((relative) => {
    let current = rootDir;
    try {
      for (const segment of relative.split("/")) {
        current = path.join(current, segment);
        const stat = fs.lstatSync(current, { throwIfNoEntry: false });
        if (!stat) return [];
        if (stat.isSymbolicLink()) return [{ path: relative, reason: "Linked path; ownership unknown" }];
        if (!stat.isDirectory()) return [{ path: relative, reason: "Unexpected path type; preserved" }];
      }
      return [{ path: relative, reason: "Legacy environment; ownership unknown" }];
    } catch {
      return [{ path: relative, reason: "Cannot inspect path; preserved" }];
    }
  });
}
// A review threshold is not permission to destroy unique diagnostics.
export function reportRetentionPlan(rootDir, options = {}) {
  const {
    now = Date.now(),
    budget = 1024 ** 3,
    maxEntries = 50_000,
    maxExpiring = RETENTION_BATCH_LIMIT,
    preserveTrailerRuns = false,
  } = options;
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(budget) ||
    budget <= 0 ||
    !Number.isSafeInteger(maxEntries) ||
    maxEntries < 1 ||
    !Number.isSafeInteger(maxExpiring) ||
    maxExpiring < 0 ||
    maxExpiring > RETENTION_BATCH_LIMIT
  )
    throw new Error("Invalid evidence review age/size limits");
  const base = path.join(rootDir, "reports/runs");
  const plan = {
    schema: 1,
    kind: "alchemy-retention-review",
    generatedAt: new Date(now).toISOString(),
    budget,
    allocatedFileBytes: 0,
    protected: 0,
    candidates: [],
    expiringCandidates: [],
    legacyToolEnvironments: legacyToolEnvironments(rootDir),
    permanentDeletionApproved: false,
    note: "Legacy diagnostics require exact-batch approval; marked runs can expire by policy. APFS allocation is not unique physical space.",
  };
  const reportsRoot = fs.lstatSync(path.join(rootDir, "reports"), { throwIfNoEntry: false });
  if (!reportsRoot?.isDirectory() || reportsRoot.isSymbolicLink()) return plan;
  const ancestorPinned = [rootDir, path.join(rootDir, "reports"), base].some(
    (directory) =>
      fs.existsSync(path.join(directory, ".retention-keep")) ||
      fs.existsSync(path.join(directory, ".retention-owner.json")),
  );
  const root = fs.lstatSync(base, { throwIfNoEntry: false });
  if (!root?.isDirectory() || root.isSymbolicLink()) return plan;
  const records = [],
    references = new Set();
  let visited = 0;
  function inventory(directory) {
    const files = [],
      pending = [directory];
    let bytes = 0,
      allocated = 0,
      newest = 0,
      pinned = ancestorPinned;
    while (pending.length) {
      if (++visited > maxEntries)
        throw new Error("Routine-evidence review inventory limit reached; all evidence preserved");
      const file = pending.pop(),
        item = fs.lstatSync(file);
      if (item.isSymbolicLink()) throw new Error("Symlink evidence is caller-owned");
      if (path.basename(file) === ".retention-keep" || path.basename(file).endsWith(".retention-owner.json"))
        pinned = true;
      if (protectedOutput(path.relative(directory, file))) pinned = true;
      if (item.isDirectory()) for (const name of fs.readdirSync(file)) pending.push(path.join(file, name));
      else if (item.isFile()) {
        bytes += item.size;
        allocated += item.blocks * 512;
        newest = Math.max(newest, item.mtimeMs);
        files.push([path.relative(directory, file), item.ino, item.size, item.mtimeMs]);
      } else throw new Error("Unexpected evidence file type; preserved");
    }
    files.sort((a, b) => a[0].localeCompare(b[0]));
    return {
      logicalBytes: bytes,
      allocatedBytes: allocated,
      newest,
      pinned,
      metadataFingerprint: createHash("sha256").update(JSON.stringify(files)).digest("hex"),
    };
  }
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) {
      plan.protected++;
      plan.incomplete = "Unknown run ownership or references; evidence preserved";
      continue;
    }
    const directory = path.join(base, entry.name),
      pointer = path.join(directory, "run.json");
    try {
      const file = fs.lstatSync(pointer);
      if (!file.isFile() || file.isSymbolicLink() || file.size > 256_000) throw new Error("Unknown run receipt");
      const receipt = JSON.parse(fs.readFileSync(pointer, "utf8"));
      if (
        !["passed", "failed"].includes(receipt.status) ||
        typeof receipt.command !== "string" ||
        receipt.runId !== entry.name
      )
        throw new Error("Unknown run ownership/status");
      const info = inventory(directory);
      plan.allocatedFileBytes += info.allocatedBytes;
      const dependencies = referencedRunIds(receipt.artifacts ?? []);
      dependencies.delete(entry.name); // A receipt can list its own output files.
      records.push({
        path: path.relative(rootDir, directory),
        id: entry.name,
        family: receipt.command,
        status: receipt.status,
        expiring: receipt.retention === "expiring-v1",
        finished: Date.parse(receipt.generatedAt),
        dependencies,
        ...info,
      });
    } catch (error) {
      plan.protected++;
      plan.incomplete = "Unknown run ownership or references; evidence preserved";
      if (visited > maxEntries) {
        plan.incomplete = error.message;
        break;
      }
    }
  }
  const latest = new Map();
  const currentPath = path.join(rootDir, "reports/current-run.json");
  if (fs.existsSync(currentPath)) {
    try {
      const pointer = fs.lstatSync(currentPath);
      if (!pointer.isFile() || pointer.isSymbolicLink() || pointer.size > 256_000)
        throw new Error("Unknown current run");
      const current = JSON.parse(fs.readFileSync(currentPath, "utf8"));
      if (typeof current.runId !== "string") throw new Error("Invalid current run");
      references.add(current.runId);
      for (const id of referencedRunIds(current.artifacts ?? [])) references.add(id);
    } catch {
      plan.incomplete = "Current run pointer cannot be read; evidence preserved";
    }
  }
  for (const record of records) {
    const key = JSON.stringify([record.family, record.status]);
    if (!latest.has(key) || latest.get(key).newest < record.newest) latest.set(key, record);
  }
  // A baseline becomes eligible only after the last run that needs it is
  // scheduled in this pass. Stopping at the batch limit or after a failed
  // removal then leaves every remaining run's dependencies in place.
  const byId = new Map(records.map((record) => [record.id, record]));
  const consumers = new Map();
  for (const record of records) {
    for (const id of record.dependencies) consumers.set(id, (consumers.get(id) ?? 0) + 1);
  }
  const newestFirst = (a, b) => b.newest - a.newest || b.id.localeCompare(a.id);
  const ready = records.filter((record) => !consumers.has(record.id)).sort(newestFirst);
  let considered = plan.allocatedFileBytes;
  while (ready.length) {
    const record = ready.pop();
    if (
      !Number.isFinite(record.finished) ||
      record.pinned ||
      references.has(record.id) ||
      latest.get(JSON.stringify([record.family, record.status])) === record ||
      (preserveTrailerRuns && /trailer/iu.test(record.path + record.family))
    ) {
      plan.protected++;
      continue;
    }
    const expireAfter = Math.max(record.newest, record.finished) + minimumRunAge(record.status, considered > budget);
    if (expireAfter > now) continue;
    const candidate = {
      path: record.path,
      logicalBytes: record.logicalBytes,
      allocatedFileBytes: record.allocatedBytes,
      metadataFingerprint: record.metadataFingerprint,
      status: record.status,
      family: record.family,
      purpose: "Historical command diagnostics",
      recovery: record.expiring
        ? "Not verified restorable; expires by policy"
        : "Not verified restorable; explicit approval required",
      action: record.expiring ? "expire by policy" : "review-only",
      ...(record.expiring ? { expireAfter } : {}),
    };
    if (plan.candidates.length < RETENTION_BATCH_LIMIT) plan.candidates.push(candidate);
    else plan.moreCandidates = true;
    if (
      !record.expiring ||
      plan.expiringCandidates.length >= maxExpiring ||
      !/^reports\/runs\/[a-z0-9-]+$/u.test(record.path)
    )
      continue;
    plan.expiringCandidates.push(candidate);
    considered -= record.allocatedBytes;
    let unlocked = false;
    for (const id of record.dependencies) {
      const count = consumers.get(id) - 1;
      consumers.set(id, count);
      if (count === 0 && byId.has(id)) {
        ready.push(byId.get(id));
        unlocked = true;
      }
    }
    if (unlocked) ready.sort(newestFirst);
  }
  plan.protected += records.filter((record) => consumers.get(record.id) > 0).length;
  plan.overBudget = plan.allocatedFileBytes > budget;
  return plan;
}

// A partial match could remove a baseline while leaving its changed consumer.
export function confirmedExpiringRuns(rootDir, options, plan = reportRetentionPlan(rootDir, options)) {
  if (plan.incomplete || !plan.expiringCandidates.length) return [];
  const confirmation = reportRetentionPlan(rootDir, options);
  const candidates = plan.expiringCandidates;
  if (confirmation.incomplete || candidates.length !== confirmation.expiringCandidates.length) return [];
  for (const [index, candidate] of candidates.entries()) {
    const verified = confirmation.expiringCandidates[index];
    if (
      candidate.path !== verified.path ||
      candidate.expireAfter !== verified.expireAfter ||
      candidate.metadataFingerprint !== verified.metadataFingerprint
    )
      return [];
  }
  return confirmation.expiringCandidates;
}

export function writeRetentionReview(rootDir, options = {}) {
  const plan = reportRetentionPlan(rootDir, options);
  const reports = path.join(rootDir, "reports");
  if (plan.legacyToolEnvironments.length && !fs.lstatSync(reports, { throwIfNoEntry: false })) fs.mkdirSync(reports);
  const item = fs.lstatSync(reports, { throwIfNoEntry: false });
  if (!item?.isDirectory() || item.isSymbolicLink()) return plan;
  const target = path.join(reports, "retention-review.json"),
    current = fs.lstatSync(target, { throwIfNoEntry: false });
  if (current) {
    if (!current.isFile() || current.isSymbolicLink()) throw new Error("Retention review destination is caller-owned");
    const previous = JSON.parse(fs.readFileSync(target, "utf8"));
    if (previous.kind !== plan.kind) throw new Error("Unknown retention review destination; preserved");
  }
  const temporary = `${target}.${process.pid}.${randomUUID()}.tmp`;
  let owned = false;
  try {
    fs.writeFileSync(temporary, JSON.stringify(plan, null, 2) + "\n", { flag: "wx" });
    owned = true;
    fs.renameSync(temporary, target);
  } finally {
    if (owned) fs.rmSync(temporary, { force: true });
  }
  return plan;
}
