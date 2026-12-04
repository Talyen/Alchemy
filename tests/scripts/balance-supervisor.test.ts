import { runNode, temporaryDirectories } from "../helpers/script-fixtures";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const temporaryDirectory = temporaryDirectories("alchemy-supervisor-");

function runSupervisor(lease: string) {
  const root = temporaryDirectory();
  const lane = join(root, "lane.py");
  const counter = join(root, "count");
  const checkpoint = join(root, "checkpoint");
  writeFileSync(
    lane,
    `import pathlib, sys
counter = pathlib.Path(${JSON.stringify(counter)})
checkpoint = pathlib.Path(${JSON.stringify(checkpoint)})
attempt = int(counter.read_text()) + 1 if counter.exists() else 1
counter.write_text(str(attempt))
if attempt > 6:
    sys.exit(90)
${lease}`,
  );
  const result = runNode(["scripts/run-balance-supervisor.mjs"], {
    cwd: process.cwd(),
    env: { ...process.env, ALCHEMY_HEAVY_LANE: lane, ALCHEMY_BALANCE_CHECKPOINT: checkpoint },
    timeout: 5000,
  });
  expect(existsSync(join(checkpoint, ".supervisor.lock"))).toBe(false);
  return { result, attempts: Number(readFileSync(counter, "utf8")), checkpoint };
}

it("retries a timed out lease and recognizes completion in a long output write", () => {
  const { result, attempts } = runSupervisor(`
if attempt == 1:
    sys.exit(124)
if attempt > 2:
    sys.exit(90)
sys.stdout.write("Heavy lane admitted fixture in slot 1/2\\nBalance report complete: " + "x" * 2048 + "\\n")
`);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toContain("retrying with the same deadline");
  expect(result.stdout).toContain("laneWaitMs=");
  expect(attempts).toBe(2);
});

it("continues past checkpoint paths containing the completion text", () => {
  const { result, attempts } = runSupervisor(`
if attempt == 1:
    print("Saved partial in /tmp/Balance report complete: notes")
else:
    print("Balance report complete: fixture")
`);
  expect(result.status, result.stderr).toBe(0);
  expect(attempts).toBe(2);
});

it.each([0, 124])("allows three stalled leases after the last saved progress (status %i)", (status) => {
  const { result, attempts, checkpoint } = runSupervisor(`
if attempt == 1:
    (checkpoint / "0.json").write_text("saved group")
(checkpoint / "report").mkdir(exist_ok=True)
(checkpoint / "report" / "matrix.json").write_text("x" * attempt)
sys.exit(${status})
`);
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("without checkpoint progress");
  expect(attempts).toBe(4);
  expect(readFileSync(join(checkpoint, "0.json"), "utf8")).toBe("saved group");
});
