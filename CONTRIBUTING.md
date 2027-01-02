# Contributing

Requires Node 24 (`>= 24.18`) and npm 11. Install dependencies with `npm ci`.
Follow [AGENTS.md](./AGENTS.md) for task worktrees, Git permissions, and local
integration. Not sure who owns a file? Run `npm run context -- <paths>`.

## What to run when you change…

Four commands cover almost all day-to-day work:

| Goal                               | Command                                        |
| ---------------------------------- | ---------------------------------------------- |
| Fast gate for your current task    | `npm run check`                                |
| Fast gate for specific files       | `npm run check -- <paths>`                     |
| Run one or two unit tests directly | `npm run test:unit -- <one-or-two-test-files>` |
| Static checks, all units, builds   | `npm run check:all`                            |

### How the task gate works

`npm run check` is your fast local sanity check before handoff. It auto-detects
your task's changed files (including uncommitted edits) and runs matching docs
and localization contracts, formatting, and lint. In a mixed or unrecorded
checkout, pass your task's paths explicitly (including deletions and both sides
of renames). Pass `--plan` if you want to preview what would run without
executing it.

Heavy checks (full unit suite, TypeScript compilation, builds, bundle budgets,
large format/lint batches, and browser/Electron suites) are deferred to CI by
default, so a green local `check` is a handoff gate, not full CI sign-off.

### Extra steps by change type

- **Player-facing text:** Finalize English wording in your worktree first, then
  run the [localization workflow](./Docs/LOCALIZATION.md#agent-workflow) once
  before your final check. Checks and builds never call a translation service.
- **Visible UI:** Do a [visual review](./Docs/UI_VISUAL_REVIEW.md) comparing
  before/after renders and exercising affected interactions, plus localization
  if copy changed.
- **Debugging a specific failure:** Run a targeted `npm run test:unit -- <file>`
  (30-second timeout on the shared Mac; investigate timeouts instead of raising
  the limit). Don't use focused runs to manually chunk a whole suite.
- **Selected browser tests:** Prefer
  [running them in CI](./tests/e2e/README.md#selected-tests-in-ci) on your pushed
  task branch over building locally.
- **Heavy local runs:** You don't need extra approval to run full units, builds,
  browser/Electron suites, or profiling locally, as long as you use the repo's
  managed npm scripts (not raw CLI flags, watch mode, or `CI=true`). On the
  shared Mac, wrap builds, heavy suites, and rendered checks in the host lane
  (`/Users/ryanmcintire/Developer/.coordination/README.md`) before integrating.
  Never kill another task's test run; check `npm run test:status` if a lane is
  busy.

When you're ready to land, run `npm run check`, integrate through the worktree
script, and complete any push/CI follow-up in [Shipping](./AGENTS.md#shipping).
For deeper gate and runner internals, see
[selection and gate details](./scripts/VERIFICATION.md#local-verification-profiles)
and [runner details](./scripts/VERIFICATION.md#compatibility-commands-and-test-runners).

### Agent preview ownership

- **Interactive browser review:** `npm run agent:browser -- <action and args>`
  gives your task its own isolated session at 1920 x 1080 (change with
  `set viewport <width> <height>`). Screenshots land in `reports/visual-review/`.
- **Repeatable captures:** `npm run visual:scenario -- --list`, then
  `npm run visual:scenario -- battle --label before` spins up a private dev
  server, seeds the scenario, and captures the settled screen. See
  [reproducible scenarios](./Docs/UI_VISUAL_REVIEW.md#reproducible-scenarios).

Integration automatically archives `reports/`, closes your task's browsers, and
removes the worktree. Pass `--keep-worktree` if you still need the preview open.
Never close all browser sessions or hijack another task's preview. See
[preview details](./scripts/VERIFICATION.md#preview-implementation-notes) for
one-shot runners and platform notes.

## Verification reuse

Local checks automatically cache deterministic passes when inputs match; CI
always runs fresh. Set `ALCHEMY_VERIFY_FRESH=1` when chasing flakiness or
timing something. See
[receipt rules](./scripts/VERIFICATION.md#verification-receipt-rules) for cache
keys and expiry.

## Test value and coverage strategy

Write tests to catch real bugs, not to bump test counts or coverage numbers.

Before adding a permanent test, ask two questions: _What concrete failure would
hurt a player or break a contract?_ and _Is this already caught somewhere
cheaper?_ Strengthening an existing assertion beats adding a new test file, and
adding no test is completely fine when existing coverage is enough or the risk
is trivial. Proving a fix works (a quick reproduction or inspection) is separate
from deciding whether to maintain a permanent regression test.

| Layer         | Worth testing permanently                                                    | Usually skip                                                                     |
| ------------- | ---------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Engine / unit | Combat interactions, save/resume recovery, shared content invariants         | Trivial wrappers, type-guaranteed checks, enumerating every card/content variant |
| Component/DOM | User action dispatches the right command and handles real failure states     | CSS class names, incidental markup, mocked-out engine math                       |
| Browser / E2E | Reload preserves progress, real keyboard focus works, animation/wiring holds | Mechanics already covered by unit tests, duplicate smoke screens, pure cosmetics |

Use representative cases and real boundaries rather than testing every card,
talent, or effect combination.

- **Deleting tests:** If a test is redundant or gets in the way of a change,
  retire or simplify it. Diagnose failures first so you never delete a test to
  hide a real bug, remove dead helpers, and include deleted/updated test paths
  in `npm run check`. See
  [maintenance details](./scripts/VERIFICATION.md#test-maintenance-details).
- **Component and hook tests:** Follow
  [component and hook conventions](./scripts/VERIFICATION.md#component-and-hook-conventions)
  for Vitest environments, mock order, and rerendering.
- **Browser E2E:** See the [E2E guide](./tests/e2e/README.md) for fixtures,
  tags, and page objects. Critical journeys run on every code
  push/PR; the full browser suite runs nightly and on releases, and the full
  Electron suite runs nightly.
- **Connected interaction tests:** Use
  [interaction coverage](./tests/interaction/README.md) for multi-step
  completion, cancellation, and stale-callback bugs (see
  [connected runner details](./scripts/VERIFICATION.md#connected-interaction-runner)).

## Hooks and workflow hygiene

- Install Git hooks with `npm run prepare`. Hooks format staged files and
  check commit messages; pre-push runs the lightweight gate on a clean tree.
  See [hook details](./scripts/VERIFICATION.md#git-hook-implementation).
- Use Conventional Commits with `User-Facing: yes` or `User-Facing: no` trailers
  so patch notes stay accurate
  ([release policy](./Docs/RELEASE.md#patch-notes-and-commit-messages)).
- Plans are optional. Only close plans owned by your task
  ([plan lifecycle](./Docs/Plans/README.md)); run `npm run docs:check:final`
  only when doing a full repo closure check.

## Static, build, and CI policy

Oxlint handles lint, TypeScript handles typechecking, and Prettier handles
formatting. Builds verify generated outputs without rewriting source files; use
the explicit asset/sync commands when authoring.

For code changes, CI runs static checks, unit tests, a web build + preview
smoke, and critical browser journeys. Docs-only changes run documentation and
formatting checks. Script tests, localization acceptance, demo, desktop, and
asset gates are path-filtered; nightly and release runs expand coverage (see
[workflows](./.github/workflows/), [RELEASE.md](./Docs/RELEASE.md), and the
[infrastructure reference](./scripts/VERIFICATION.md#toolchain-and-ci-reference)).

When something fails in CI or locally, start with
[failure-first triage](./scripts/VERIFICATION.md#failure-first-triage): read the
compact digest first, form a hypothesis, and only open the specific log or trace
you need.
