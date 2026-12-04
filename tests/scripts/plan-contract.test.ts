import { temporaryDirectories } from "../helpers/script-fixtures";
import fs from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import { finishTerminalPlans } from "../../scripts/finish-plans.mjs";
import { parsePlanMetadata } from "../../scripts/lib/plan-checks.mjs";
import { createPlan, planTemplate, safePlanName } from "../../scripts/new-plan.mjs";

function fixture() {
  const plansDir = createTemporaryDirectory("alchemy-plans-");

  const write = (name: string, status: string) =>
    fs.writeFileSync(
      path.join(plansDir, name),
      planTemplate(name, "2026-10-05").replace("status: active", `status: ${status}`),
    );
  write("Complete.md", "complete");
  write("Cancelled.md", "cancelled");
  write("Active.md", "active");
  write("Blocked.md", "blocked\nreason: pending approval");
  fs.writeFileSync(path.join(plansDir, "Unrelated.md"), "unfinished metadata");
  return { plansDir, write };
}

const createTemporaryDirectory = temporaryDirectories();

it("deletes only named terminal plans, with a non-mutating preview and no archive", () => {
  const { plansDir } = fixture();
  const before = fs.readdirSync(plansDir);
  const names = ["Complete.md", "Cancelled.md"];
  expect(finishTerminalPlans({ plansDir, names, dryRun: true })).toEqual(names.map((n) => path.join("Docs/Plans", n)));
  expect(fs.readdirSync(plansDir)).toEqual(before);
  finishTerminalPlans({ plansDir, names });
  expect(fs.readdirSync(plansDir)).toEqual(["Active.md", "Blocked.md", "Unrelated.md"]);
});

it.each(
  [[], ["Missing.md"], ["Active.md"], ["Blocked.md"], ["../Complete.md"], ["README.md"], ["Unrelated.md"]].map(
    (invalid) => ({ invalid }),
  ),
)("preflights the full selection without deleting earlier valid plans: %j", ({ invalid }) => {
  const { plansDir, write } = fixture();
  write("README.md", "complete");
  const names = invalid.length ? ["Complete.md", ...invalid] : [];
  const before = fs.readdirSync(plansDir);
  expect(() => finishTerminalPlans({ plansDir, names })).toThrow();
  expect(fs.readdirSync(plansDir)).toEqual(before);
});

it("rejects duplicate statuses and symlinked plans without deleting selected work", () => {
  const { plansDir, write } = fixture();
  write("Conflict.md", "active\nstatus: complete");
  expect(() => finishTerminalPlans({ plansDir, names: ["Complete.md", "Conflict.md"] })).toThrow(
    "duplicate metadata key",
  );
  fs.symlinkSync(path.join(plansDir, "Complete.md"), path.join(plansDir, "Linked.md"));
  expect(() => finishTerminalPlans({ plansDir, names: ["Complete.md", "Linked.md"] })).toThrow("regular file");
  expect(fs.existsSync(path.join(plansDir, "Complete.md"))).toBe(true);
});

it("finishes a named Markdown plan with spaces without removing its neighbors", () => {
  const { plansDir, write } = fixture();
  const name = "Release checklist.md";
  write(name, "complete");
  const before = fs.readdirSync(plansDir);
  expect(finishTerminalPlans({ plansDir, names: [name], dryRun: true })).toEqual([path.join("Docs/Plans", name)]);
  expect(fs.readdirSync(plansDir)).toEqual(before);
  finishTerminalPlans({ plansDir, names: [name] });
  expect(fs.readdirSync(plansDir)).toEqual(before.filter((file) => file !== name));
});

it("refuses creation and completion through a symlinked plan directory", () => {
  const { plansDir } = fixture();
  const linkedDir = path.join(createTemporaryDirectory("alchemy-plan-link-"), "Plans");
  fs.symlinkSync(plansDir, linkedDir, "dir");
  const before = fs.readdirSync(plansDir);
  expect(() => createPlan("New", "2026-10-05", linkedDir)).toThrow("Plan directory must not be a symlink");
  expect(() => finishTerminalPlans({ plansDir: linkedDir, names: ["Complete.md"] })).toThrow(
    "Plan directory must not be a symlink",
  );
  expect(fs.readdirSync(plansDir)).toEqual(before);
});

it("requires blocked reasons, valid dates and safe scaffold names", () => {
  expect(parsePlanMetadata(planTemplate("Example", "2026-02-31")).errors).toContain("updated must be an ISO date");
  expect(parsePlanMetadata(planTemplate("Example", "2026-10-05").replace("active", "blocked")).errors).toContain(
    "blocked plans require reason",
  );
  expect(() => safePlanName("../unsafe")).toThrow();
});

it("creates plans exclusively without following dangling symlinks or replacing existing work", () => {
  const { plansDir } = fixture();
  const danglingTarget = path.join(plansDir, "other-file");
  fs.symlinkSync(danglingTarget, path.join(plansDir, "Linked.md"));
  expect(() => createPlan("Linked", "2026-10-05", plansDir)).toThrow("Plan already exists");
  expect(fs.existsSync(danglingTarget)).toBe(false);
  expect(() => createPlan("Active", "2026-10-05", plansDir)).toThrow("Plan already exists");
  expect(fs.readFileSync(path.join(plansDir, "Active.md"), "utf8")).toContain("# Active.md");
  createPlan("New", "2026-10-05", plansDir);
  expect(fs.readFileSync(path.join(plansDir, "New.md"), "utf8")).toContain("# New");
});
