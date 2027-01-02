# Scripts implementation map

Use [Commands](../Docs/COMMANDS.md#script-command-reference) to choose a command,
[CONTRIBUTING](../CONTRIBUTING.md#what-to-run-when-you-change) to select checks,
and this map to locate their implementation owners.

[Verification implementation](./VERIFICATION.md) covers gate nesting, changed-path
selection, reports, build validation, and receipt caching.

Keep command entry points directly in `scripts/`. Asset registries and pipeline
helpers live together in `assets/`, with TypeScript declarations beside their
modules. Sound desk mapping, media, server and board modules live in `audio-review/`;
`audio-review.mjs` remains its command entry point. `lib/agent/`, `lib/release/`, `lib/verification/`, `lib/performance/`, and `lib/playthrough/` group subsystem implementations; general process and repository helpers remain directly in `lib/`.

The standalone [combat feedback lab](./combat-feedback-lab/README.md) compares
Alchemy, Trinket, and proposed animation presets with synchronized playback,
individual controls, and portable settings. It runs without a game build.

## Trailer production

`trailer.mjs` owns automated media production. `trailers/` contains the strict edit
model, offline capture runtime, FFmpeg encoding/mixing and isolated Remotion
renderer/dependencies. `tests/trailers/scenarios.ts` reuses production content and
the browser staging helpers. [Trailer production](../Docs/TRAILERS.md) owns recipes,
quality targets, setup and retained bundles; these tools do not enter the game build.

## Assets

Use the [asset workflow](../Docs/WORKFLOWS-ASSETS.md#asset-lifecycle) to choose an authoring command
or freshness check. Asset and sync commands validate selectors before writing, including in skip mode.

| Operation                    | Implementation                                                                                                                                                   |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Prepare media                | `assets.mjs` dispatches to `prepare-assets.mjs`. `assets/optimize-pipelines.mjs` schedules the art, sound, music and boss idle optimizers.                       |
| Check media                  | `check-prepared-assets.mjs` coordinates source freshness checks. Its outputs-only mode uses `assets/check-asset-outputs.mjs`.                                    |
| Sync or check generated code | `sync-generated.mjs` selects `sync-art-barrels.mjs`, `sync-version-metadata.mjs`, or both. The art command reads the prepared manifest and writes named exports. |

Under `scripts/assets/`, `asset-sources.mjs` resolves masters, `asset-constants.mjs` owns
transform settings and managed directories, and `asset-manifest-cache.mjs` owns hashes and manifest publication.
`asset-pipeline-runner.mjs` runs manifest entries for art, music and the OGG sound phase.
`optimize-boss-idles.mjs` in the parent directory checkpoints each completed master.

## Agent owner lookup

`agent-diff.mjs` owns `review:diff` and `review:status`: complete inventories on disk, bounded task patches/status in the terminal. Generated/media details expand with `--full <path>`.

| Concern                                           | Implementation owner              |
| ------------------------------------------------- | --------------------------------- |
| Owner sections and implementation entry points    | `lib/agent/agent-context.mjs`     |
| Markdown fences, headings, and section extraction | `lib/agent/markdown-sections.mjs` |

`run-compact.mjs`, `lib/run-command.mjs`, and `lib/compact-output.mjs` own compact one-shot diagnostics and complete logs.

[Agent discovery](../Docs/AGENT_DISCOVERY.md) documents command options
and their interpretation. Discovery metadata must reference canonical prose rather than
copying it, and it does not own verification selection. The search fallback skips deleted
tracked files and files removed during a search, while other read errors fail.

## Release and patch notes

| Output or operation                                          | Implementation owner                                                                    |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Player notes from commits and trailers                       | `generate-patch-notes.mjs`                                                              |
| Release orchestration (`release`, `release:hotfix --hotfix`) | `release.mjs` → `lib/release/release-runner.mjs`                                        |
| Build version stamping                                       | `sync-version-metadata.mjs` (sequenced by `release-runner.mjs` post-bump)               |
| Release artifact validation                                  | `verify-release.mjs` → `lib/release/release-checks.mjs`                                 |
| Tag-vs-package check                                         | `verify-release.mjs --skip-package` (also run locally pre-push by `release-runner.mjs`) |
| Steam upload                                                 | `steam-upload.mjs`                                                                      |
| Verified build                                               | `build-verified.mjs`                                                                    |

[RELEASE](../Docs/RELEASE.md#patch-notes-and-commit-messages) owns timing, note policy,
and the release decision flow.

Desktop: `ensure-electron.mjs` (orchestrator) → `electron-download.mjs` + `electron-path.mjs`
(pure predicates); `dist-desktop.mjs` → `verify-desktop-package.mjs`.
`lib/release/desktop-build-config.mjs` validates release configuration before both the
verified desktop build and direct packaging. `desktop/after-pack.cjs` locates
default V8 snapshots with one directory walker on all supported Node versions,
then installs the browser-process copies before enabling their fuse. The build wrapper rejects conflicting mode selectors before validation or Vite, so `build:desktop` always builds desktop mode.
Packaged Windows startup: `smoke-desktop.mjs` resolves the artifact and invokes
`smoke-desktop.ps1` for native accessibility verification (see [RELEASE](../Docs/RELEASE.md#packaged-windows-startup-check)).

[`steam/platforms.json`](../steam/platforms.json) must list at least one of `win`, `linux`, or `mac` in `targets`. The `package.json` build blocks own per-platform packaging configuration. Sentry release and desktop sourcemap mode are owned by `lib/release/sentry-release.mjs`; chunk splitting is owned by `lib/vite-chunks.mjs`. Vite uses only Rolldown chunk groups.

## Audits (periodic sweep, not a push gate)

`npm run audit` runs `audit.mjs`, which dispatches to `audit-all.mjs` when no
selector is supplied, including with `--verbose`. `npm run audit:all` is the
same sweep via `audit.mjs --all` (thin forward, not a separate entry).
Pass a focused selector after npm's `--`, for example
`npm run audit -- --types`, to dispatch one probe instead. `--all` runs the
measurable sweep; it does not execute every guide in [Docs/Audits](../Docs/Audits/README.md).
`audit-type-escapes.mjs` and `audit-change-amplification.mjs` report
advisory trends without thresholds; read or Git failures still fail execution.
Interpret type-escape counts through the [Type Safety audit](../Docs/Audits/TypeSafetyAudit.md)
and co-edit trends through the [Simplification audit](../Docs/Audits/SimplificationAudit.md).
`runs:show` supplies advisory process evidence rather than a handoff gate.

## Test / E2E

Invocation, fixtures and routes belong to the [E2E guide](../tests/e2e/README.md).
[Performance](../Docs/PERFORMANCE.md) and [headless careers](../Docs/SIMULATION.md#headless-careers)
own their respective workflows.

CI, nightly, and release callers own job prerequisites, path filters, and shard matrices.
`web-build.yml`, `web-e2e.yml`, `demo-e2e.yml`, `electron-e2e.yml` and `localization-qa.yml` under `.github/workflows/`
own shared execution and artifact retention. `release-package.yml` builds both editions
and returns each producer's artifact ID; the release caller owns serialized delivery.

| Concern                                    | Implementation owner                                                                                                                                |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Named browser routes and aliases           | `run-e2e-route.mjs`; all `E2E_ROUTES` use `test:e2e:route -- <name>`, including `shop-screen` → `shop` and `homestead-screen` → `homestead` aliases |
| CI summary entry                           | `ci-summarize.mjs --vitest/--playwright/--all`; a positional filename containing `playwright` selects that format                                   |
| Report parsing and bounded publication     | `lib/verification/vitest-summary.mjs`, `playwright-summary.mjs`, shared `report-summary.mjs`                                                        |
| Frame profiling                            | `run-performance.mjs` → `lib/performance/performance-runner.mjs`                                                                                    |
| Headless career CLI and worker             | `run-playthrough.mjs` → `lib/playthrough/playthrough-runner.mjs`; `run-playthrough-worker.mjs` → `lib/playthrough/career-worker.mjs`                |
| Balance, loot and content-report bootstrap | `lib/vite-report-server.mjs` (middleware-mode Vite)                                                                                                 |

Summary headers use supplied stats; walked assertions supply slowest tables via
`collectPlaywrightTests` and shared `topSlowestTests`, so inconsistent inputs may
produce differing header/table totals. Malformed reports, negative/noninteger
counters and unknown assertion outcomes fail with retained diagnostics.

Command entries retain CLI lifecycle/artifact registration; their implementations
are import-safe. Balance, loot and content-audit entries use `defineScript` and
leave run receipts, resolving report paths from the script root. One-shot suite,
build and profiling CLIs use [shared command execution](#command-execution-and-argument-handling)
for compact summaries, full logs and supported streaming options. Profiling validates
options before builds/downloads. Career/performance-case workers use `runCommandAsync`
to stop process trees on deadline/cancellation; interrupted careers retain their
journal prefix and starting-state evidence. Performance models/scenarios stay in `performance/`.

## Development

[Local development](../Docs/COMMANDS.md#local-development) owns invocation,
checkout selection, preparation and port settings. `dev.mjs` resolves the source
checkout for browser development; desktop startup adds Steam App ID synchronization.
Vite and Electron share a lifetime: exiting either process stops the other,
and the first exit determines the command's status.
Desktop startup waits for a successful HTTP response and releases the readiness
response body before launching Electron.

## Cleanup (`clean` = explicit reset, `prune:transient` = expiry)

Use `npm run prune:transient -- --dry-run` to preview routine expiry. Use
`npm run clean -- --dry-run` to preview an explicit reset.

| Automatic expiry target             | When it becomes eligible                                                                                                                                                    |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Git diff inventories                | After 24 hours. `--days=<number>` changes this cutoff only.                                                                                                                 |
| Verification-cache receipts         | After both the recorded completion and the file modification are at least 24 hours old.                                                                                     |
| Managed run diagnostics             | Successful runs after 24 hours, failed runs after 72 hours. Above 1 GiB of managed diagnostics, failures can qualify after 24 hours.                                        |
| Managed lyric and font environments | After 30 days without use, once the tool's inherited process lock is available.                                                                                             |
| Failed local package staging        | After 24 hours, if the isolated output still matches its receipt. A keep marker, symlink, unresolved owner, newer success or applicable upload attempt protects the output. |

Only run receipts marked for expiry qualify. Pruning keeps the current run, the
latest success and failure per command, and the baselines needed by any run that
stays. It selects the oldest eligible runs first and removes a consumer before
its baseline. Runs that reference one another in a cycle stay together for manual
review. A pass can expire up to 64 runs in the checkout and up to 64 more
across sealed, marked integration bundles. Trailer runs in those bundles and
entire trailer or legacy bundles stay protected. Pins, ownership markers, locks,
source files, saves, artwork, footage, patches and release artifacts also protect
a run. An incomplete inventory preserves the runs in that checkout or bundle.

A pruning pass records historical candidates and known legacy tool environments in
`reports/retention-review.json`. Dry runs leave that file alone. Legacy reports
and environments stay available for inspection. Worktree finishing preserves
evidence and skips rebuildable dependency and cache directories, including the
known legacy `reports/boss-lyrics/venv`. On supported filesystems, finishing uses
independent copy-on-write copies.

For an explicit reset, `npm run clean` selects rebuildable Vite and trailer
webpack caches. Pass additional selectors after `--`.

| Selector      | Additional targets                                                                     |
| ------------- | -------------------------------------------------------------------------------------- |
| `--builds`    | Renderer and package outputs                                                           |
| `--reports`   | Reports and test evidence                                                              |
| `--caches`    | Tool environments under `.cache/` (stop their owners first)                            |
| `--processes` | Alchemy-owned test listeners. Add `--include-dev-port` to include the normal dev port. |
| `--all`       | All four selectors, including report deletion                                          |

Report-producing commands register ownership per checkout. Pruning skips a busy
checkout and explicit cleanup refuses deletion. A loopback mutex serializes
registration and deletion. An abandoned guard can be reclaimed once its owner is
confirmed dead. Check ownership manually for tools outside this coordination.
Cleanup leaves linked dependency caches and shared Playwright caches alone.

On non-Windows hosts, local packaging stages a new canonical package in an
isolated attempt directory and promotes it on success. Attempt receipts live in
`.cache/build-retention/`. Successful packages,
pre-existing outputs, release-mode attempts and distributed packages stay outside
automatic expiry. Steam upload attempts protect the package even when the remote
outcome is uncertain.

`npm run storage:report -- --json reports/storage/baseline.json` records logical
file sizes for shared Git/dependencies, checkout assets, reports and existing build
outputs without building or deleting anything. The optional JSON destination must
be a file under `reports/` with no symlinks in its path. Shared roots are resolved explicitly;
nested links are excluded. Areas overlap and APFS clones/compression can change
physical disk use, so do not sum the rows or call them measured free space.
`check:bundle` enforces shipping media and complete renderer budgets as well as
JavaScript. Packaging records each output's bytes under `reports/storage/`.

## Worktree / git safety

[AGENTS.md](../AGENTS.md) owns [shipping permission](../AGENTS.md#shipping) and task isolation;
[CONTRIBUTING](../CONTRIBUTING.md#what-to-run-when-you-change) owns verification.
The ordinary sequence, from the original workspace, is:

```sh
node scripts/agent-worktree.mjs create --task <slug>
node scripts/agent-worktree.mjs status --task <slug> # inspect or resume
# Implement, check and commit in .worktrees/<slug>.
node scripts/agent-worktree.mjs integrate --task <slug>
# Review the reported integrated delta from main; cleanup is automatic.
```

Status shows the task checkout, base, working paths, recorded integration and latest
check receipt. It marks a task receipt current only when main, source identity and
selected paths still match. Other and older receipts remain historical or unverified.
It suggests the next action but does not attest review, visual acceptance or CI;
confirm those separately before integration. Commands that edit or check task files
run in the task checkout; integration and finish run from the original workspace.
If cleanup is blocked, status shows the recorded reason and the finish retry command.

Creation starts `agent/<slug>` from committed local main and links dependencies.
The branch's `alchemyTaskBase` records original provenance; task checks compare
against the latest shared ancestor with main. Existing branches resume their
current commit. Use a new slug for new work, or incorporate main when deliberately
resuming old work. `--base` selects a different starting point for a new branch;
`--detached` creates a verification-only checkout. `integration` is reserved.
The asset checkout defaults and restoration commands are described under
[Dedicated integration checkout](#dedicated-integration-checkout). For a new independent clone,
`git clone --filter=blob:none <repository-url>` avoids downloading historical file
contents until needed; it does not shrink an existing clone or rewrite history.
Commands locate the original workspace from the shared Git directory, including
when invoked from a task. The original workspace's management entry point forwards
to the dedicated main checkout so retained workspace source can stay unchanged.

### Dedicated integration checkout

New task checkouts default to omitting `assets/sources/` when the target
revision supports output-only development/build validation and has prepared art,
music and sounds. Committed runtime media, generated code, test inputs and desktop
icons remain present. Older/incomplete revisions use full assets. Use
`create --task <slug> --full-assets` or `git sparse-checkout disable` for direct
source authoring. Source checks and preparation restore selected missing
non-trailer masters automatically without replacing existing files.
`--code-only` remains an alias for automatic defaults; it cannot be combined with
`--full-assets`. Missing-source preparation preserves outputs and prints restoration guidance.

Large retained tracked assets (at least 256 KiB) automatically use per-file APFS
copy-on-write from clean same-commit files in the dedicated main checkout (primary
before adoption). No peer task is a source. An optional Python standard-library
bridge calls Apple's `clonefile` directly; unavailable Python, unsupported
platforms/volumes, dirty/mismatched sources and checkout filters use ordinary Git.
Clones are checked against target blob bytes/modes. Git owns fresh indexes and
normal status/stat checks; dependencies/build databases are not copied. Git's
registration/index locks arbitrate concurrent creation. The report includes omitted
and cloned logical bytes and population/first-status time, not unique physical
savings on APFS. Existing task checkouts retain their configuration.

One-time adoption uses `node scripts/agent-worktree.mjs setup-integration`.
This explicitly moves main ownership to `.worktrees/integration`: the original
workspace receives a new `workspace/main` branch (or an unused numbered variant)
at the same commit. Only its symbolic HEAD changes; staged, unstaged and untracked
files and the index are preserved. Unfinished Git operations block setup.
Setup rolls HEAD back if worktree creation fails and is idempotent after success.
After each integration the original workspace fast-forwards to main, but only when
it is on its `workspace/main` branch with no uncommitted or untracked files, no
commits of its own and no unfinished Git operation. Otherwise it stays as it is and
integration prints why, so it can still lag main. `create` and `integrate` also warn
when the installed `node_modules` there, which every worktree links, differs from
main's lockfile. Run `npm ci` there by hand once no other session is running checks;
it is never automatic because reinstalling would break their runs. Read current committed source
in the dedicated checkout; run task checks in task checkouts and push
commands in the dedicated main checkout. Releases still need an explicit request.
The original workspace's `npm run dev` delegates to the checkout owning local
`main`; `scripts/dev.mjs` is a self-contained bootstrap that delegates both
preparation and serving to main's current launcher. Use `npm run dev:local` for
an explicit workspace preview. Task worktrees keep checkout-local development.
Do not run this migration as part of ordinary task creation or switch another
checkout's branch. The dedicated checkout is for integration; implement in task
worktrees. Until adoption, integration supports the old clean-main layout.

### Integration and finish phases

`status --task <slug>` reports the task checkout, original base, changes, recorded
integration and the next action. It is a read-only snapshot; it cannot infer whether
review or checks were completed. Successful integration records attempts and elapsed
verification and integration time in its state file. It records the verified main
commit for review of the exact integrated delta; older records fall back to the
original base and may include concurrent main changes. Failed attempts write separate
records under `reports/integrations/attempts/` with their phase, reason and timings;
they do not replace integration or cleanup state. Abrupt process termination cannot
write a failure record. Older records lack these metrics and the verified review base.

Integration holds a per-task lock. Under the shared repository lock it snapshots
main and merges it into the clean task, releases the shared lock to verify the
combined result, then reacquires it to revalidate both branches, commits and clean
status before fast-forwarding main. If main advanced, it merges and checks again.
Unfinished Git operations, including bisects, block advancement. Failures preserve
work. Locks are OS-owned loopback listeners; waits are cancellable, stop after the
[local wait limit](./VERIFICATION.md#local-test-lane-local-test-lanemjs) and never
reclaim another owner. Test waits never hold the shared integration lock.
Resolve understood conflicts in the task and retry. Never update main manually.
Integration automatically finishes its own checkout after advancing main; review
the exact reported base and commit from main or the retained task branch. Pass
`--keep-worktree` when a preview or further work needs that checkout. Trailer tasks,
changes to trailer paths and checkouts containing `output/trailers/` stay open.
No command pushes. `list` flags integrated checkouts whose cleanup is pending or
blocked for review; it does not infer inactivity or remove them.

`reports/integrations/<slug>.json` records integration and cleanup separately.
The automatic finish (or an explicit `finish` retry) requires the unchanged, clean task commit to be contained in main. It
closes only task browsers, preserves the complete `reports/` directory and other
non-build ignored files in a unique evidence bundle, then removes only that
registered checkout. The task branch remains. A failure prints a finish retry
command and leaves integration complete; inspect the state file and reported
recovery path before retrying. Finishing also holds the managed lyric and font
environment locks for the whole removal, and refuses to proceed while either tool is active.

Cleanup rejects changed/locked registrations, unfinished work, submodules,
symlinks in evidence and links escaping the task. It stages the checkout under
`~/.codex/worktree-archives/Alchemy/` before unregistering, restoring it if
unregistration fails. `CODEX_WORKTREE_ARCHIVE_ROOT` overrides that external staging
root; cross-filesystem moves fail without deleting the source. `recovery.json`
records the original checkout, branch and commit. Evidence stays in the original
workspace's reported bundle; its `integration.json` lists preserved paths.
Finishing deletes these without preserving them: `node_modules/` at any depth,
`.cache/`, `dist/`, `dist-demo/`, `dist-desktop/`, `Website/dist/`, `Website/downloads/`, `release-desktop/`,
`release-desktop-demo/`, `coverage/`, `test-results/`, `playwright-report/`,
`.vite/`, `.worktrees/` and `reports/boss-lyrics/venv/`. Move irreplaceable files
from them elsewhere under `reports/` before finish.

The legacy `remove` command retains its explicit removal semantics; prefer
`finish` for completed tasks. Never force-remove unfinished work or delete unmerged branches you did not create (`integrate` and `finish` retain `agent/<slug>` by default; once merged, deleting a temporary branch you created is allowed under [Shipping](../AGENTS.md#shipping)). `scripts/bin/git` routes destructive Git operations through
`git-safety-guard.mjs`; `setup-git-safety.mjs` installs the PATH hook. Failed safety
inspection blocks the command without changing files, index, refs or stashes.

## Reproducible visual scenarios

`visual-scenario.mjs` validates the scenario, locale, viewport, seed, port and label,
then runs the shared Playwright fixture through the managed test lane.
`playwright.scenario.config.ts` uses one Chromium worker, isolated storage, a
strict private server, reduced motion and a fixed clock. Checkpoints live in
`tests/visual/scenarios.ts`; the existing pixel baselines reuse the battle fixture.
Captures and source/settings metadata live under ignored `reports/visual-review/`.
[Visual review](../Docs/UI_VISUAL_REVIEW.md#reproducible-scenarios) owns usage.

## Command execution and argument handling

`lib/script-run.mjs` owns CLI lifecycles: simple entries use `defineScript`,
asset transform pipelines use `runPipelineScript` (same gating plus the
`{ ok, error }` result convention). Entries with custom usage/exit-code flows
(path selection, plan metadata) stay hand-rolled on `isMainModule`.
Exit codes are 0 = pass, 1 = check failed, 2 = bad invocation (`UsageError`;
`defineScript` maps it to 2, hand-rolled entries do the same).

`lib/cli-args.mjs` owns simple flag parsing (`--flag`, `--key=value`,
`--key value`, `-m value`, `--` passthrough) so new CLIs do not hand-roll
another validator. Path selection stays on `lib/verification/changed-paths.mjs`; complex
CLIs (audit, performance) keep bespoke validators until migrated.

`lib/run-command.mjs` owns subprocess execution: `runTaskCommand` supplies the
compact one-shot interface and full logs; `runCommand`/`runCommandAsync` supply
captured output for callers that own their summaries, with complete logs when
`logPath` is set. `runStreamCommand` supplies inherited output for explicit live
mode and desktop setup, packaging, and startup checks. Do not use raw `spawnSync` in scripts — the
documented long-running owners are `repository-paths.mjs:runGit` (single git spawn with
stale-cache overrides; `git-safety-guard` must exec past its own shim and
`release-runner` keeps mockable flows) and `agent-worktree.mjs` worktree git.
`runStreamCommand` supports deadlines via `timeout`, allowing bounded-deadline desktop CLIs
(`ensure-electron`, `dist-desktop`, `smoke-desktop`) to use the shared runner directly.

`lib/command-invocation.mjs` resolves installed Node tools and npm without a shell,
keeping arguments literal and never downloading missing tools. Interrupted
commands fail even without a numeric exit status. Output formatters bound display
without changing command success; exposure metrics remain advisory.

## Script declarations

Keep TypeScript declarations beside the JavaScript module (the .d.mts extension beside .mjs), following the module's actual exports. Tests import those modules normally. Shared interface types belong to their implementation owner and are imported by other declarations; do not recreate wildcard ambient declarations in tests. Update the adjacent declaration when changing a script's public interface, and run source/test type checks.

## Temporary dependency compatibility patches

`npm ci` runs `patch-dependency-compat.mjs` after installation. The `overrides` in
`package.json` pin minimatch and tar for current advisory fixes, and node-gyp to
the release that supports tar 8 directly. The script adapts packaging and
release tools that still consume older minimatch APIs. When raising the minimatch
override, update `MINIMATCH_VERSION` in the script too. The script checks package
versions and expected source text before patching and is safe to run again on an
already patched install. Do not use `--ignore-scripts` for normal development or
CI.

`tests/scripts/dependency-compat.test.ts` exercises the old and new ASAR paths,
legacy glob callback and synchronous traversal, file filtering, cleanup,
release ignore rules, and node-gyp's checksummed header download. Remove each
adaptation once its parent uses a compatible maintained API. Update the guards and
rerun these tests, the dependency audit, release dry run, build and desktop
packaging checks. Windows packaging and the complete CI workflow remain required.
