#!/usr/bin/env node
/** Validate durable Markdown links, paths, commands, anchors, and reachability. */
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, extname, join, relative, resolve } from "node:path";
import { REPO_ROOT as ROOT, runGit } from "./lib/repository-paths.mjs";
import { validateContextCatalog } from "./lib/agent/agent-context.mjs";
import { isMainModule } from "./lib/is-main-module.mjs";
import { BUILD_ARTIFACT_DIRS, TRANSIENT_ARTIFACT_DIRS } from "./lib/clean-dev-artifacts.mjs";
import { extractMarkdownLinkTargets, headingSlugs } from "./lib/agent/markdown-sections.mjs";

const IGNORED_DIRECTORIES = new Set([
  ".git",
  ".worktrees",
  "node_modules",
  ...BUILD_ARTIFACT_DIRS,
  "dist-desktop",
  ...TRANSIENT_ARTIFACT_DIRS,
  "release-notes",
]);

const MARKDOWN_EXTENSIONS = new Set([".md", ".mdx"]);

/** Reachability exemption: active plans and agent-local workflows need no inbound owner links. */
export function isReachabilityExempt(relativePath) {
  return relativePath.startsWith("Docs/Plans/") || relativePath.startsWith(".agents/");
}

function ignoredWorkingPaths(rootDir) {
  // Exported source trees lack Git metadata and use the directory skips above.
  if (!existsSync(join(rootDir, ".git"))) return new Set();
  const result = runGit(rootDir, ["ls-files", "--others", "--ignored", "--exclude-standard", "--directory", "-z"]);
  if (result.status !== 0)
    throw new Error(`Could not inspect ignored documentation paths: ${result.error?.message ?? result.stderr}`);
  return new Set(
    result.stdout
      .split("\0")
      .filter(Boolean)
      .map((file) => resolve(rootDir, file)),
  );
}

function* markdownFiles(directory, ignoredPaths) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (ignoredPaths.has(file)) continue;
    if (entry.isDirectory()) {
      if (!IGNORED_DIRECTORIES.has(entry.name)) yield* markdownFiles(file, ignoredPaths);
    } else if (MARKDOWN_EXTENSIONS.has(extname(file))) {
      yield file;
    }
  }
}

function localLink(file, { target, index }) {
  const hash = target.indexOf("#");
  try {
    const pathname = decodeURIComponent(hash < 0 ? target : target.slice(0, hash));
    const anchor = hash < 0 ? "" : decodeURIComponent(target.slice(hash + 1));
    return { target, index, path: pathname ? resolve(dirname(file), pathname) : file, anchor };
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
    return { target, index, path: null, anchor: "" };
  }
}

function markdownFacts(rootDir = ROOT) {
  return Array.from(markdownFiles(resolve(rootDir), ignoredWorkingPaths(rootDir)), (file) => {
    const source = readFileSync(file, "utf8");
    const links = extractMarkdownLinkTargets(source)
      .filter(({ target }) => !/^(?:https?:|mailto:)/iu.test(target))
      .map((link) => localLink(file, link));
    return { file, relativePath: relative(rootDir, file).replaceAll("\\", "/"), source, links };
  });
}

function finding({ relativePath, source }, index, target) {
  const line = source.slice(0, index).split("\n").length;
  return `${relativePath}:${line} -> ${target}`;
}

export function checkLocalMarkdownLinks(facts = markdownFacts()) {
  const broken = [];
  for (const doc of facts) {
    for (const link of doc.links) {
      if (!link.path || !existsSync(link.path)) broken.push(finding(doc, link.index, link.target));
    }
  }
  return broken;
}

export function checkDocumentedNpmScripts(facts = markdownFacts()) {
  const { scripts } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
  const missing = [];
  for (const doc of facts) {
    for (const match of doc.source.matchAll(/npm (?:--silent )?run ([a-zA-Z0-9:_-]+)/gu)) {
      if (!Object.hasOwn(scripts, match[1])) missing.push(finding(doc, match.index, match[1]));
    }
  }
  return missing;
}

export function checkMarkdownHeadingAnchors(facts = markdownFacts()) {
  const sources = new Map(facts.map(({ file, source }) => [file, source]));
  const slugs = new Map();
  const broken = [];
  for (const doc of facts) {
    for (const link of doc.links) {
      if (!link.anchor || !MARKDOWN_EXTENSIONS.has(extname(link.path))) continue;
      if (!slugs.has(link.path)) {
        if (!sources.has(link.path) && !statSync(link.path, { throwIfNoEntry: false })?.isFile()) continue;
        slugs.set(link.path, headingSlugs(sources.get(link.path) ?? readFileSync(link.path, "utf8")));
      }
      if (!slugs.get(link.path).has(link.anchor)) broken.push(finding(doc, link.index, link.target));
    }
  }
  return broken;
}

export function checkDurableDocumentReachability(rootDir = ROOT, facts = markdownFacts(rootDir)) {
  const documents = new Map(
    facts.filter((doc) => !isReachabilityExempt(doc.relativePath)).map((doc) => [doc.file, doc]),
  );
  const reachable = new Set(["AGENTS.md", "README.md"].map((name) => resolve(rootDir, name)));
  // Set iteration visits newly added documents and skips links already followed.
  for (const file of reachable) {
    for (const link of documents.get(file)?.links ?? []) {
      if (documents.has(link.path)) reachable.add(link.path);
    }
  }
  return [...documents.values()].filter((doc) => !reachable.has(doc.file)).map((doc) => doc.relativePath);
}

export function checkSkillIndexCompleteness() {
  const skillsDir = join(ROOT, ".agents", "skills");
  const indexPath = join(skillsDir, "README.md");
  if (!existsSync(skillsDir) || !existsSync(indexPath)) return [];
  const skillNames = readdirSync(skillsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(skillsDir, entry.name, "SKILL.md")))
    .map((entry) => entry.name)
    .sort();
  const tableSource = readFileSync(indexPath, "utf8")
    .split("\n")
    .filter((line) => line.startsWith("|"))
    .join("\n");
  const routedNames = new Set(
    [...tableSource.matchAll(/`([a-z][a-z0-9-]+)`/gu)].map((match) => match[1]).filter((name) => name !== "none"),
  );
  return [
    ...skillNames.filter((name) => !routedNames.has(name)).map((name) => `skill index missing: ${name}`),
    ...[...routedNames]
      .filter((name) => !skillNames.includes(name))
      .map((name) => `skill route has no SKILL.md: ${name}`),
  ];
}

export const DOCUMENTATION_CONTRACTS = [
  ["local Markdown links", checkLocalMarkdownLinks],
  ["documented npm scripts", checkDocumentedNpmScripts],
  ["Markdown heading anchors", checkMarkdownHeadingAnchors],
  ["agent discovery catalog", () => validateContextCatalog(ROOT)],
];

export function checkDocumentationContracts(facts = markdownFacts()) {
  return DOCUMENTATION_CONTRACTS.flatMap(([name, check]) => check(facts).map((failure) => `${name}: ${failure}`));
}

export function reportDocumentationContracts() {
  const facts = markdownFacts();
  const advisories = [
    ["durable document reachability", checkDurableDocumentReachability(ROOT, facts)],
    ["skill index completeness", checkSkillIndexCompleteness()],
  ];
  for (const [name, findings] of advisories) {
    for (const message of findings) console.warn(`Documentation advisory — ${name}: ${message}`);
  }
  const failures = checkDocumentationContracts(facts);
  if (failures.length > 0) {
    console.error("Documentation contracts failed:");
    for (const failure of failures) console.error(`- ${failure}`);
    return false;
  }
  console.log(`Documentation contracts passed (${DOCUMENTATION_CONTRACTS.length} checks).`);
  return true;
}

if (isMainModule(import.meta.url)) {
  process.exitCode = reportDocumentationContracts() ? 0 : 1;
}
