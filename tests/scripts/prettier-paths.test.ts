import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PRETTIER_NEVER_FORMAT_RE, filterPrettierPaths } from "../../scripts/lib/verification/prettier-paths.mjs";

describe("prettier-paths", () => {
  it("filters staged paths to Prettier-relevant files", () => {
    expect(
      filterPrettierPaths([
        "Docs/ARCHITECTURE.md",
        "oxlint.config.ts",
        "src/App.tsx",
        "assets/sources/2d Assets/foo.png",
        ".github/workflows/ci.yml",
        ".agents/skills/verifier/SKILL.md",
        "performance/catalog.json",
        "stryker.config.mjs",
        "scripts/agent-context.d.mts",
      ]),
    ).toEqual([
      "Docs/ARCHITECTURE.md",
      "oxlint.config.ts",
      "src/App.tsx",
      ".github/workflows/ci.yml",
      ".agents/skills/verifier/SKILL.md",
      "performance/catalog.json",
      "stryker.config.mjs",
      "scripts/agent-context.d.mts",
    ]);
  });

  it("skips prettier-ignored paths even when staged explicitly", () => {
    expect(filterPrettierPaths(["package-lock.json", "src/lib/game-data/assets.generated.ts", "src/App.tsx"])).toEqual([
      "src/App.tsx",
    ]);
  });

  it("skips symlinks, which Prettier rejects when named explicitly", () => {
    const dir = mkdtempSync(join(tmpdir(), "prettier-paths-"));
    try {
      const target = join(dir, "AGENTS.md");
      const link = join(dir, "CLAUDE.md");
      writeFileSync(target, "# Rules\n");
      symlinkSync("AGENTS.md", link);
      expect(filterPrettierPaths([target, link])).toEqual([target]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("keeps the staged-path skip subset in sync with .prettierignore", () => {
    const ignore = readFileSync(join(process.cwd(), ".prettierignore"), "utf8");
    for (const entry of ["package-lock.json", "assets.generated.ts"]) {
      expect(ignore).toContain(entry);
    }
    // The regex is the staged-path subset, not a full mirror: build outputs
    // stay in .prettierignore only.
    expect(PRETTIER_NEVER_FORMAT_RE.test("package-lock.json")).toBe(true);
    expect(PRETTIER_NEVER_FORMAT_RE.test("src/App.tsx")).toBe(false);
  });
});
