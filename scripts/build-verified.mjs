#!/usr/bin/env node
/** Non-mutating verified build: validate generated outputs then invoke Vite directly without lifecycle preparation. */
import { syncGenerated } from "./sync-generated.mjs";
import { runTaskCommand } from "./lib/run-command.mjs";
import { defineScript, UsageError } from "./lib/script-run.mjs";
import { validateDesktopBuildConfig } from "./lib/release/desktop-build-config.mjs";
import { REPO_ROOT } from "./lib/repository-paths.mjs";
import { beginBuildAttempt, finishBuildAttempt } from "./lib/build-retention.mjs";
import { releaseEdition } from "./lib/release/game-edition.mjs";

function parseBuildArgs(argv = process.argv.slice(2)) {
  const modes = [];
  let live = false;
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--live" || arg === "--verbose") {
      live = true;
      continue;
    }
    if (arg === "--mode" || arg === "-m") {
      const mode = argv[++index];
      if (!mode || mode.startsWith("-")) throw new UsageError("Build mode requires a value.");
      modes.push(mode);
    } else if (arg.startsWith("--mode=") || arg.startsWith("-m=")) {
      const mode = arg.slice(arg.indexOf("=") + 1);
      if (!mode) throw new UsageError("Build mode requires a value.");
      modes.push(mode);
    }
  }
  const isDesktop = argv.includes("--desktop") || modes.includes("desktop");
  if (new Set(modes).size > 1 || (isDesktop && modes.some((mode) => mode !== "desktop"))) {
    throw new UsageError("Conflicting build modes: desktop builds require mode desktop.");
  }
  // Strip our own --desktop selector plus only leading vite/build positionals
  // (e.g. `npm run build -- vite build`). Filtering every occurrence would drop
  // legitimate user args such as `--mode build-preview`; the exact-match break
  // this guards against is a user `--mode build` value colliding with positionals.
  const viteForward = argv.filter((a) => !["--desktop", "--live", "--verbose"].includes(a));
  while (viteForward.length > 0 && (viteForward[0] === "vite" || viteForward[0] === "build")) {
    viteForward.shift();
  }

  const viteArgs = ["build"];
  if (isDesktop && modes.length === 0) viteArgs.push("--mode", "desktop");
  viteArgs.push(...viteForward);
  return { viteArgs, isDesktop, live, help: argv.includes("--help") || argv.includes("-h") };
}

async function build({ viteArgs, isDesktop, live, help }) {
  if (help) {
    const result = await runTaskCommand("npx", ["vite", ...viteArgs], { cwd: REPO_ROOT, live });
    return result.status ?? 1;
  }
  if (isDesktop) validateDesktopBuildConfig();

  // These read-only checks are independent. Settle both before building or
  // reporting failures so a rejected check never leaves background work behind.
  const checks = await Promise.allSettled([
    runTaskCommand("node", ["scripts/localization.mjs", "check"], { cwd: REPO_ROOT }).then((result) => {
      if (result.status !== 0) throw new Error("Localization is not current; run npm run i18n:tasks.");
    }),
    syncGenerated({ check: true }),
  ]);
  const failures = checks.filter((result) => result.status === "rejected").map((result) => result.reason);
  if (failures.length > 0) throw new AggregateError(failures, failures.map(String).join("\n"));

  const attempt = beginBuildAttempt(REPO_ROOT, { kind: "build", target: releaseEdition().rendererDirectory });
  let success = false;
  try {
    const result = await runTaskCommand("npx", ["vite", ...viteArgs], {
      cwd: REPO_ROOT,
      label: isDesktop ? "desktop build" : "web build",
      live,
    });
    if (result.error) {
      console.error(`Failed to run vite ${viteArgs.join(" ")}:`, result.error.message);
    }
    success = result.status === 0;
    return result.status ?? 1;
  } finally {
    finishBuildAttempt(REPO_ROOT, attempt, success);
  }
}

export async function runBuildVerified(argv) {
  return build(parseBuildArgs(argv));
}

defineScript(import.meta.url, build, {
  preflight: parseBuildArgs,
  artifacts: !process.argv.includes("--help") && !process.argv.includes("-h"),
});
