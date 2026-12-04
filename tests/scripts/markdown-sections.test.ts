import { temporaryDirectories } from "../helpers/script-fixtures";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { checkDurableDocumentReachability } from "../../scripts/check-documentation-contract.mjs";
import {
  extractMarkdownLinkTargets,
  headingSlugs,
  readDocumentSection,
} from "../../scripts/lib/agent/markdown-sections.mjs";

const createTemporaryDirectory = temporaryDirectories();

it("checks live links without treating fenced or inline examples as maintained paths", () => {
  const source = [
    "````md",
    "[example](missing.md)",
    "```",
    "[still an example](also-missing.md)",
    "````",
    "~~~md",
    "[tilde example](missing-again.md)",
    "~~~",
    "`[inline 🎨](missing-inline.md)` and `` `[nested](missing-nested.md)` ``",
    String.raw`\[escaped](missing-escaped.md)`,
    "[Read `README.md`](README.md#develop)",
  ].join("\r\n");
  expect(extractMarkdownLinkTargets(source)).toEqual([{ target: "README.md#develop", index: source.indexOf("[Read") }]);
});

it("resolves full, collapsed and shortcut references using the first case-insensitive definition", () => {
  const source = [
    "[Guide][Shared Owner] [Shared Owner][] [Shared Owner] [unresolved]",
    '[shared  owner]: ./Docs/ARCHITECTURE.md "Owner"',
    "[SHARED OWNER]: wrong.md",
    "[unused]: unused.md",
  ].join("\n");
  const links = extractMarkdownLinkTargets(source);
  expect(links.map(({ target }) => target)).toEqual(Array(3).fill("./Docs/ARCHITECTURE.md"));
  expect(links.map(({ index }) => source.slice(index, index + 1))).toEqual(["[", "[", "["]);
});

it("retains complete destinations with spaces, balanced parentheses, escapes and optional titles", () => {
  const source = String.raw`[Spaced](<Docs/Owner Guide.md#heading> "Owner")
[Parentheses](Docs/Owner(v2(nested)).md 'Owner')
[Escaped](Docs/Owner\(v2\).md)
[Image](images/diagram.svg "[Shared Owner]")
[Shared Owner]: wrong.md
[Broken](Docs/unbalanced(.md)`;
  expect(extractMarkdownLinkTargets(source).map(({ target }) => target)).toEqual([
    "Docs/Owner Guide.md#heading",
    "Docs/Owner(v2(nested)).md",
    "Docs/Owner(v2).md",
    "images/diagram.svg",
  ]);
});

it("allocates unique heading anchors when an authored suffix collides with a repeated heading", () => {
  expect([...headingSlugs("## Topic\n## Topic-1\n## Topic\n## Topic-1\n```md\n## Example\n```\n## Topic")]).toEqual([
    "topic",
    "topic-1",
    "topic-2",
    "topic-1-1",
    "topic-3",
  ]);
});

it("uses the same Markdown headings for anchors and section boundaries", () => {
  const root = createTemporaryDirectory("alchemy-doc-headings-");
  const lines = ["# Guide", "   ## C#", "    ## code", "~~~", "## example", "~~~", "### Child ###", "##", "## Next"];
  fs.writeFileSync(path.join(root, "Guide.md"), lines.join("\r\n"));
  expect([...headingSlugs(lines.join("\r\n"))]).toEqual(["guide", "c", "child", "next"]);
  expect(readDocumentSection(root, "Guide.md", "C#")).toMatchObject({
    start: 2,
    end: 7,
    text: lines.slice(1, 7).join("\n"),
  });
});

it.each(["", "\n", "\r\n"])("reports physical lines at EOF and preserves section text (%j)", (ending) => {
  const root = createTemporaryDirectory("alchemy-doc-range-");
  const source = "# Guide\n## Last\nbody" + ending;
  fs.writeFileSync(path.join(root, "Guide.md"), source);
  expect(readDocumentSection(root, "Guide.md")).toMatchObject({ start: 1, end: 3, text: source.replace("\r\n", "\n") });
  expect(readDocumentSection(root, "Guide.md", "Last")).toMatchObject({ start: 2, end: 3 });
});

it("follows reference-style owner links for reachability while leaving example-only documents orphaned", () => {
  const root = createTemporaryDirectory("alchemy-doc-links-");

  fs.writeFileSync(
    path.join(root, "README.md"),
    "[Owner][guide]\n\n[guide]: <Owner Guide.md>\n\n```md\n[Example](Orphan.md)\n```\n",
  );
  fs.writeFileSync(path.join(root, "Owner Guide.md"), "# Owner\n");
  fs.writeFileSync(path.join(root, "Orphan.md"), "# Orphan\n");
  expect(checkDurableDocumentReachability(root)).toEqual(["Orphan.md"]);

  execFileSync("git", ["init", "--quiet"], { cwd: root });
  fs.writeFileSync(path.join(root, ".gitignore"), ".cache/\n");
  fs.mkdirSync(path.join(root, ".cache"));
  fs.writeFileSync(path.join(root, ".cache/tool.md"), "# Installed tool\n");
  execFileSync("git", ["add", "README.md", "Owner Guide.md"], { cwd: root });
  expect(checkDurableDocumentReachability(root)).toEqual(["Orphan.md"]);

  fs.appendFileSync(path.join(root, "Owner Guide.md"), "[Next](Orphan.md)\n");
  expect(checkDurableDocumentReachability(root)).toEqual([]);
});
