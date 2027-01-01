# Verification implementation

High-level policy and what to run day-to-day live in
[CONTRIBUTING](../CONTRIBUTING.md#static-build-and-ci-policy). This page is
the technical reference for how Alchemy's check scripts, test lanes, caches,
hooks, and CI gates work under the hood.

## Checks / verification (nesting order)

| Concern                  | Implementation owner                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------- |
| Completion orchestration | `check.mjs`, `lib/verification/check-plan.mjs`                                                          |
| Changed-path selection   | `verify-changed.mjs`, `lib/verification/change-routes.mjs`, `lib/verification/changed-paths.mjs`        |
| Fixed Node smoke         | `run-local-tests.mjs`, `vitest.local.config.ts`                                                         |
| Step digests & logs      | `lib/run-step.mjs` (shared by `check` and `verify`)                                                     |
| Docs & plan contracts    | `check-docs.mjs` (`--plans-only`, `--final`), `check-documentation-contract.mjs`, `lib/plan-checks.mjs` |
| Verification receipts    | `lib/verification/verification-cache.mjs`                                                               |
| Bundle budgets           | `lib/verification/bundle-budget.mjs`                                                                    |
| Formatting               | `run-prettier.mjs`, `lib/verification/prettier-paths.mjs`, `.prettierignore`                            |
| Plans                    | `new-plan.mjs`, `finish-plans.mjs` ([plan lifecycle](../Docs/Plans/README.md#task-handoff))             |
| Selection byte budgets   | `lib/verification/selection-budgets.mjs` (`INLINE_ARGS_BYTES`, `RELATED_SELECTION_BYTES`)               |
| Test concurrency & lanes | `lib/verification/test-concurrency.mjs`, `lib/verification/local-test-lane.mjs`                         |

Core wiring rules:

- `lib/repository-paths.mjs` normalizes paths (`toRepoRelative`) and wraps Git
  calls (`runGit`, disabling stale caches). `git-safety-guard.mjs` is the only
  exception because it must invoke the real `git` binary past its own shim.
- `resolveRoutePlan` feeds `check-plan.mjs` so `--plan` previews and real runs
  execute the exact same step definitions. Route globs are precompiled once.
- Full-repo and dependency-related selections run with 1 worker to cap JSDOM and
  subprocess memory on shared machines.

### Task selection

- **Bare `npm run check`** (including `--plan` and `--full`) diffs `HEAD`
  against its merge base with local `main`, unions in working-tree paths, and
  keeps both sides of renames. Merging `main` excludes unrelated tasks' changes.
- **Unrecorded branches** require explicit paths. Missing explicit paths fail
  before Vitest can silently ignore them.
- **`--diff`** selects all dirty working-tree files (only use when every dirty
  file belongs to your task). **`--committed HEAD`** selects one commit's paths.
- New files appearing mid-run invalidate the run's source guard.

## Local verification profiles

[CONTRIBUTING](../CONTRIBUTING.md#what-to-run-when-you-change) owns day-to-day
gate scope and local execution rules.

- **Default `npm run check`:** runs `verify-changed.mjs` (documentation
  contracts) plus applicable localization, formatting, and lint. Unit suites,
  TypeScript, builds, and bundle budgets are deferred to CI, as are format/lint
  batches with more than 50 files or any file over 256 KB.
- **`verify-changed.mjs`:** defaults to docs contracts. Pass `--unit` for
  changed/related unit tests plus lifecycle, save, desktop, and tooling suites;
  pass `--full` to include report and asset routes.
- **`npm run check:all`:** selects the full repo and collapses overlapping unit
  commands into a single complete unit run.
- **Locks:** `lib/exclusive-port.mjs` provides cancellable (`AbortSignal`)
  waiting for test and integration locks without stealing active ports.

### CI, docs, and bundle contracts

- **Route alignment:** `.github/workflows/ci.yml` owns CI path filters;
  `tests/scripts/ci-path-filters.test.ts` pins them to `change-routes.mjs` so
  they cannot drift. Shared tooling, Node/npm config, and bundle-budget changes
  select both renderer builds and desktop-family gates.
- **Documentation gate (`docs:check`):** scans tracked and new Markdown/MDX
  (skipping code blocks, worktrees, build outputs, reports, and release notes).
  Broken local links, heading anchors, documented npm scripts, and discovery
  pointers fail the gate; reachability from `README.md`/`AGENTS.md` and skill
  index completeness are advisory.
- **Generated outputs:** validated in layers through one `syncGenerated`
  implementation: `sync-generated --check` (barrels/version),
  `assets:check:outputs` (prepared outputs only), `assets:check` (source
  freshness), and the pre-build guard in `build-verified.mjs`.
- **Bundle budgets (`check:bundle`):** checks total JS, chunk sizes, and
  renderer assets for the active `ALCHEMY_EDITION` (`dist/` for full,
  `dist-demo/` for demo; see [edition policy](../Docs/STEAM_DEMO.md#edition-contract)).
  Web and desktop builds share that output directory, so run them sequentially
  and check right after each build.
- **Preview smoke:** starts its own Vite preview server (failing if the port is
  occupied) and verifies real JS, CSS, and MP3 responses rather than HTML
  fallbacks.

## Failure-first triage

Start with the compact digest before opening raw logs. Never paste full logs,
traces, snapshots, or report directories into agent context when a narrower file
pinpoints the failure.

| Failure type         | Start here                                                                                                                                                                                                                                                                                    |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit test            | Run `npm run test:unit -- <test-path>` for compact output; inspect the failing assertion and nearest fixture.                                                                                                                                                                                 |
| Changed-path `check` | Open `reports/current-run.md` (points to the latest run digest with `L` line refs into the sibling `.log`).                                                                                                                                                                                   |
| Hosted CI            | `gh run list --workflow ci.yml --commit <sha> --json databaseId,headSha,status,conclusion,url`, then `gh run watch <id> --exit-status`. For missing static locations, query the failed job's [check-run annotations](https://docs.github.com/en/rest/checks/runs#list-check-run-annotations). |
| Playwright E2E       | Compact failure summary + `test-results/failures/<run-id>/<name>.md` (accessibility snapshot, console, trace). Keep files in place for CI summaries; see [E2E tags](../tests/e2e/README.md#tags).                                                                                             |
| E2E audit            | `npm run test:e2e:audit` writes `reports/e2e-audit-report.md`. `--reuse-timings` reuses a report under 1 hour old (cannot combine with Playwright filters).                                                                                                                                   |
| Balance              | `reports/balance-findings.html` and its JSON summary; drill into `reports/balance-full/` only as needed.                                                                                                                                                                                      |
| Recent failures      | `npm run runs:show -- --status failed --last 10` lists recent failures with their primary evidence paths.                                                                                                                                                                                     |

Useful triage helpers:

- **`npm run compact -- <cmd>`** runs any one-shot command with bounded terminal
  output while saving full stdout/stderr to `reports/compact/<run-id>/output.log`
  (use normal streaming for watch/headed sessions).
- **`ALCHEMY_RUN_ID`** is set once by outer runners (and derived from job/attempt
  in CI); don't mutate it mid-run. Battle warnings use the `[Enemy Turn]` prefix.
- **`npm run ci:summarize -- --all`** merges Vitest and Playwright results into
  one run (a missing report marks the run `missing-report`).
- **Cleanup:** preview expiry with `npm run prune:transient -- --dry-run` or
  explicit report resets with `npm run clean -- --reports --dry-run` (see
  [cleanup policy](./README.md#cleanup-clean--explicit-reset-prunetransient--expiry)).
- GitHub CLI is optional for PR/CI follow-up; never run `gh auth login`.

## Compatibility commands and test runners

Use [CONTRIBUTING](../CONTRIBUTING.md#what-to-run-when-you-change) for ordinary
work. These lower-level commands remain available for targeted diagnosis:

| Command                      | Scope                                                                             |
| ---------------------------- | --------------------------------------------------------------------------------- |
| `npm test`                   | Three fixed Node smoke suites (skips the local test lane)                         |
| `check:task`                 | Explicit alias for task-scoped `check`                                            |
| `check:broad`, `check:full`  | `check --full`: selected units, full static checks, applicable builds             |
| `test:full`, `test:unit:all` | `test:unit`; unfiltered runs all units in [vitest.config.ts](../vitest.config.ts) |
| `verify`                     | Documentation routes only                                                         |
| `verify:unit`                | Selected unit routes only                                                         |
| `verify:full`                | Selected units, documentation, and broader report/asset routes                    |

Note that `vitest.config.ts` excludes `tests/balance/` and `tests/playthrough/`
(see [simulation guide](../Docs/SIMULATION.md#owners-and-verification)).

### Local test lane (`local-test-lane.mjs`)

One-shot Vitest and Playwright commands through `run-compact.mjs` share a
host-wide concurrency budget
([implementation](./lib/verification/local-test-lane.mjs)):

- **Two concurrent slots:** one **broad** lane (broad units, directories,
  coverage, browser suites) and one **focused** lane (1–2 explicit
  `*.test.ts(x)` files, forced to 1 worker).
- **Waiting:** a second run in either lane waits up to 30 s locally, then fails
  without starting any work. Set `ALCHEMY_LOCK_WAIT_MS` to a longer limit in
  milliseconds (`0` fails immediately). GitHub Actions waits without a limit,
  printing status every 30 s. The same limit applies to integration locks.
- **Inspection:** `npm run test:status` (`--json` supported) lists active owners
  and queued runs. Never terminate another task's run.
- **Bypass:** raw CLI and watch/debug sessions bypass the lane and must be
  coordinated manually.

## Preview implementation notes

- Outside a task identity, or on Windows, `agent:browser` passes through to the
  native CLI without resizing user-attached sessions. Close a task's browser
  explicitly with `npm run agent:browser -- close`.
- Keep one-shot Playwright/Electron runs on the managed lane rather than
  detached daemons. If another repo is running heavy rendered inspection on the
  same machine, wait for it to finish before starting another.
- DOM suites use [tests/jsdom-environment.ts](../tests/jsdom-environment.ts),
  which swaps Node's storage descriptors cleanly so JSDOM owns `localStorage`
  and `sessionStorage`.
- Git working-tree discovery disables `core.fsmonitor` and `core.untrackedCache`
  per call so stale caches never hide dirty files.

## Verification receipt rules

`lib/verification/verification-cache.mjs` implements local
[verification reuse](../CONTRIBUTING.md#verification-reuse):

- **Eligible commands:** deterministic unit selections and supporting type,
  localization, format, and lint stages in the same checkout. Docs-only checks,
  builds, browsers, assets, report-producing checks, and CI always run fresh.
- **Reuse conditions:** receipt is under 1 hour old (no renewal on reuse), the
  original run took at least 5 seconds, reuse saves more than 2x the scan cost,
  and command, ordered args, Node/env, resolved `node_modules`, and local file
  metadata (mode, size, mtime/ctime, inode) all match. Committing unchanged
  files does not invalidate a receipt.
- **Overrides & deadlines:** set `ALCHEMY_VERIFY_FRESH=1` to bypass reuse.
  Supporting stages have a 60 s deadline, Node smoke has 30 s, and unit tests
  use their own deadlines after lane acquisition.
- Source/catalog edits also trigger the offline
  [localization freshness check](../Docs/LOCALIZATION.md#agent-workflow).

## Test maintenance details

[CONTRIBUTING](../CONTRIBUTING.md#test-value-and-coverage-strategy) owns when
to add or retire tests. Implementation rules:

- **Keep scenarios focused:** share fixtures for common invariants, but don't
  mash unrelated checks into one giant journey.
- **Aggregate exhaustive sweeps:** for sweeps like the affix matrix, collect
  violations into a total plus a few concrete examples instead of running
  thousands of individual matchers.
- **Timeouts:** local Vitest defaults to 5 s per test and 10 s per hook; use
  `ciTimeout(ms)` for genuinely slower suites (deadlines are disabled in CI).
- **Temp roots for CLI packaging tests:** always run package/release CLI tests
  in temporary directories, never against the checkout's real output or Steam
  build folders.
- **Lint policy tests:** batch fixtures through `lintFixtures` in
  `tests/helpers/lint-fixture.ts` to share a real linter launch without losing
  path overrides or line-level assertions.

## Component and hook conventions

- **Vitest projects (`vitest.config.ts`):** `dom` runs React (`*.test.tsx`),
  hooks (`use-*`, `*-hook`), and browser-API suites (name non-React DOM tests
  `*.dom.test.ts`); `engine` runs battle and content rules with shared modules;
  `node` runs the remaining storage, desktop-contract, and tooling suites. Worker ceilings: 4 for default/ship, 1 for full/related/focused.
- **Mock import order:** keep shared mock-harness imports above the modules they
  mock (or use hoisted mocks). Oxlint suppressions always need a reason.
- **Unmounting:** `tests/setup-dom.ts` lets Testing Library unmount after every
  test, and `tests/jsdom-environment.ts` finishes queued React work before the
  window is removed. New suites do not need their own `cleanup` hook.
- **Hook rerenders:** pass changing inputs via
  `renderHook(cb, { initialProps })` and `rerender(nextProps)`.

## Git hook implementation

Install hooks with `npm run prepare` (`lefthook`):

- **pre-commit:** runs Prettier on staged files matching
  `scripts/lib/verification/prettier-paths.mjs`.
- **commit-msg:** runs `commitlint`.
- **pre-push:** runs `npm run check -- --pre-push` over outgoing ref changes
  (full tree for new remote refs; skipped for branch deletions). Requires a
  clean checkout whenever source checks are selected, and validates committed
  asset integrity (`assets:check` for asset changes, `assets:check:outputs`
  otherwise).
- **Plans:** follow [plan handoff](../Docs/Plans/README.md#task-handoff) for
  task-owned plans and `docs:check:final`.

## Toolchain and CI reference

- **Runtime & compilers:** Node 24 (`>= 24.18`), npm 11, TypeScript 7 (with
  checkout-local `.cache/tsbuild/` so worktrees sharing `node_modules` never
  collide), Oxlint (`oxlint.config.ts` + `oxlint-tsgolint`), Prettier, and
  dependency-cruiser (SWC). ESLint is installed only as the peer host for
  Oxlint's JS plugin bridge.
- **Dependencies & security:** Dependabot checks npm lockfiles and Actions
  weekly ([.github/dependabot.yml](../.github/dependabot.yml)).
  `dependencies` holds only what the packaged Electron main process loads, since
  electron-builder copies that whole tree into the app. Renderer libraries go in
  `devDependencies`; Vite already bundles them.
  Routine minor and patch updates share grouped PRs; majors arrive separately.
  `npm run check:dependencies` audits moderate+ advisories in the main lockfile;
  audit the trailer lockfile with
  `npm audit --prefix scripts/trailers --package-lock-only --audit-level=moderate`.
  The nightly workflow runs both. Dependabot does not update `overrides` pins, so
  raise those by hand when the audit reports them.
  Install scripts are restricted to the `allowScripts` list in `package.json` (`fsevents` disabled). Keep the temporary `overrides`
  in the main and trailer `package.json` files only until upstream ranges patch
  them.
- **Targets:** desktop renderer targets Electron 45 (Chromium 156); web QA uses
  Vite's baseline. React Compiler Babel omits intermediate source maps on
  ordinary web builds; desktop hidden maps remain enabled.

| Command                           | Role                                                                                                                        |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `npm run check:static`            | Generated outputs, formatting, source/test types, and Oxlint                                                                |
| `npm run lint:ci`                 | Static aggregate for code changes: localization, `check:static`, docs, dead code, import boundaries, and architecture smoke |
| `npm run build` / `build:desktop` | Validated web or desktop build (never rewrites tracked sources; use `sync:*` or asset commands to regenerate)               |
| `npm run assets:check`            | Read-only asset source freshness check                                                                                      |
| `npm run test:e2e:critical`       | Critical player journeys, run on every code push                                                                            |

- **Unit test speed:** `tests/helpers/asset-url-plugin.ts` replaces art and video
  imports with their URLs, so tests neither load one module per image nor read
  the boss videos to build Vitest's cache keys. The `engine` project covers the
  rules and content folders listed in `vitest.config.ts` and shares loaded
  modules between files; a file there that mocks modules, globals or timers moves
  to the isolated `node` project automatically. Keep store, storage and DOM
  suites isolated: sharing modules fails different tests depending on file order.
  CI splits the unit, script and Electron suites with a `shard` matrix.
- **Windows package check:** CI reuses a cached Steamworks binding keyed by its
  build script, patches and lockfile, and packages with `--uncompressed`.
  Releases always compile the binding and compress the installer.
- **CI topology (`.github/workflows/`):** docs-only changes run
  `docs:check` and `format:check`. Code changes run `lint:ci`, Vitest without
  `tests/scripts/`, a web build + preview smoke, and critical browser journeys.
  Script tests, representative localization, demo acceptance, desktop packaging,
  Electron tests, and asset integrity are path-gated. Nightly runs all locales
  and the full browser and Electron suites; Sunday's run adds battle mutation,
  performance discovery, and entry-export dead code. Release runs all locales, the full
  browser and demo suites, and packaged Windows checks, but not the full Electron
  suite. `browser-tests.yml` runs
  [chosen browser specs](../tests/e2e/README.md#selected-tests-in-ci) on demand.
- **CI checkout & caching:** static/unit jobs use 1-commit checkouts (history
  tests create fixture repos); change detection and releases fetch full history.
  Renderer/package CI jobs exclude `assets/sources/` to match code-only
  worktrees. Jobs that never decode the boss videos, music or marketing media
  skip those too, and the shared setup action leaves empty stand-ins so file
  lists and links still check out. A job that reads or builds that media must
  not exclude it. External GitHub Actions are pinned to full commit SHAs with version
  comments.
- **Failure reporting:** independent static checkers run to completion even when
  a sibling fails; compact summaries split their budget across failures and link
  to full logs.
- **Releases:** release validation stays deliberately redundant to protect
  published artifacts; see [RELEASE.md](../Docs/RELEASE.md).

## Connected interaction runner

[Interaction coverage](../tests/interaction/README.md) owns lifecycle families,
seed budgets, replay/shrink commands, and Electron canaries. Ordinary CI runs
the fixed cases; nightly sets `ALCHEMY_INTERACTION_TIER=nightly` for deeper
seeds. Local execution follows
[CONTRIBUTING](../CONTRIBUTING.md#what-to-run-when-you-change).
