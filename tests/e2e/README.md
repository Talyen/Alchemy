# E2E tests and helpers

Browser specs live in [`specs/`](./specs/), Electron specs in
[`tests/electron/`](../electron/), shared helpers in
[`tests/browser-helpers.ts`](../browser-helpers.ts), layout checks in
[`layout-assertions.ts`](./layout-assertions.ts), page objects in
[`tests/pages/`](../pages/), and fixtures in
[`tests/fixtures/e2e.ts`](../fixtures/e2e.ts).

For CI tiers and resource coordination, see
[CONTRIBUTING.md](../../CONTRIBUTING.md). When a test fails, start with
[failure-first triage](../../scripts/VERIFICATION.md#failure-first-triage).

## Running focused checks

### Selected tests in CI

Prefer this to a local build when you need browser results but not a live
preview. Commit, then push your task branch and choose the specs:

```sh
git push origin HEAD:refs/heads/agent/<slug>
gh workflow run browser-tests.yml --ref agent/<slug> -f specs="run-setup labyrinth" -f grep="difficulty"
gh run list --workflow browser-tests.yml --branch agent/<slug> --limit 1
```

`specs` matches spec names or paths; `grep` is optional. Delete the remote branch
when the task lands. The repository is public, so push only work that can be seen.

### Browser and Electron commands

You can run browser and Electron suites locally without extra approval, using
the shared Mac host lane in
[Contributing](../../CONTRIBUTING.md#what-to-run-when-you-change). For
interactive UI review, use the
[managed preview](../../CONTRIBUTING.md#agent-preview-ownership) and
[visual review](../../Docs/UI_VISUAL_REVIEW.md).

```sh
# One-time Chromium setup
npx playwright install chromium

# Current-source browser run (dev server + local test lane)
npm run test:e2e:dev -- tests/e2e/specs/menu-navigation.spec.ts

# Named route against current source (see scripts/run-e2e-route.mjs)
PLAYWRIGHT_VITE_MODE=dev npm run test:e2e:route -- homestead

# Desktop Electron smoke (rebuild desktop renderer first)
npm run build:desktop && npm run test:ship:desktop

# Specific Electron spec (removes smoke-only filter)
PLAYWRIGHT_ELECTRON_FULL=1 npm run test:ship:desktop -- tests/electron/electron-security.spec.ts

# Visual regression (macOS baselines under tests/visual/baselines/darwin/)
npm run build && npm run test:visual
```

Key execution rules:

- **Dev vs. preview:** `test:e2e`, `test:e2e:route`, and `test:visual`
  default to preview mode (serving the existing build). Rebuild after edits, or
  for the first two use `test:e2e:dev` / `PLAYWRIGHT_VITE_MODE=dev`. Keep `ALCHEMY_EDITION` consistent
  ([edition contract](../../Docs/STEAM_DEMO.md#edition-contract)), and never
  rebuild while a preview suite is running.
- **Ports:** Browser tests default to port `4173` (override with
  `PLAYWRIGHT_BROWSER_PREVIEW_PORT`), performance uses `PLAYWRIGHT_PERF_PORT`
  (`4176`). Occupied ports fail fast instead of reusing another checkout's
  server (see [playwright-shared.ts](../playwright-shared.ts)). For raw
  Playwright calls, pass `--project=chromium` with an equals sign.
- **Electron launches:** Local runs default to hidden background mode
  (`ALCHEMY_ELECTRON_BACKGROUND=1`), skipping native fullscreen tests unless
  `ALCHEMY_ELECTRON_BACKGROUND=0` is set. CI runs a visible window inside Xvfb.
  Packaged Windows startup is verified separately by the
  [packaged Windows startup check](../../Docs/RELEASE.md#packaged-windows-startup-check).
- **Avoid contention:** Run browser batches serially and keep full Vitest
  separate. If workers time out with GPU-stall warnings, isolate with
  `--workers=1` before touching assertions or timeouts.

## Test import

- Always `import { test, expect } from "../../fixtures/e2e"` for browser specs
  (import types from `@playwright/test`). Electron specs use
  `launchElectronApp`, which creates and cleans up an isolated temp profile
  (never run save tests against a real desktop profile).
- **Fast mode:** Request `fastBattle` or call `useFastBattle(page)` only when
  real timing is not under test. Animation canaries must never enable fast mode.
- **Runtime errors:** `runtimeErrors` automatically fails on uncaught page,
  console, sound, and React errors. For intentionally provoked errors, assert
  and drain them with `expect(runtimeErrors.splice(0)).toEqual([...])`.
- **Failure digests:** `autoDiagnostic` writes a bounded failure digest
  (accessibility snapshot or HTML fallback, navigation timing, and pending/
  failed requests) to `test-results/failures/<run-id>/<diagnostic-id>.md` and
  lists it in that directory's `index.json`.

## Choosing browser coverage

Follow [test value and coverage strategy](../../CONTRIBUTING.md#test-value-and-coverage-strategy):
add a browser journey only for a distinct, consequential browser failure that
unit or DOM tests cannot catch.

- **Motion and transient feedback:** Assert real frames or transition events,
  never just CSS properties. Arm renderer samplers before input via
  `observe-during-action.ts` so assertions do not race short-lived DOM states.
  Keep real-timing canaries (`specs/battle-end-turn-canary.spec.ts`,
  `specs/draw-discard-animations.spec.ts`).
- **Responsive, a11y, and visual regression:** Functional responsive tests cover
  five boundary viewports (containment and reachability).
  `specs/accessibility.spec.ts` runs axe WCAG A/AA checks. `npm run test:visual`
  checks four 1920 x 1080 macOS baselines (`-- --update-snapshots` only for
  intentional visual changes after inspecting every diff). Wider viewport
  galleries belong to [desktop layout review](../layout-review/README.md).
- **Connected interaction and Electron canaries:** Multi-step lifecycle families
  live in [interaction coverage](../interaction/README.md); Steam/Electron
  acceptance lives in `tests/electron/interaction-canaries.spec.ts` (set
  `PLAYWRIGHT_ELECTRON_FULL=1` to run it, and add
  `ALCHEMY_INTERACTION_TIER=nightly` to include `@interaction-nightly` cases).

## Navigation, saves, and battle helpers

Use [browser-helpers.ts](../browser-helpers.ts) for supported exports; import
other modules directly.

| Need                          | Helper                                                              | Notes                                                                                  |
| ----------------------------- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Open mode selection           | `navigation.ts`: `openGameModeSelect`, `selectGameMode`             | Retries Play if bootstrap unmounts the menu                                            |
| Select hero                   | `tests/pages/menu-page.ts`: `MenuPage.selectCharacterAndContinue`   | Clicks portrait directly                                                               |
| Start battle or destination   | `battle-setup.ts`: `startBattleWithDeck`, `startAtDestination`      | Bootstraps battle or destination                                                       |
| Inject mid-battle             | `save-injection.ts`: `injectActiveBattle`                           | Boots directly into battle (pass translated Continue label as 4th arg for non-English) |
| Win and claim reward          | `battle-setup.ts`: `winBattleAndClaimReward`                        | Wins via combat and claims first reward card                                           |
| Seed exact persisted state    | `save-injection.ts`: `injectSaveState`, `injectMysterySummaryVisit` | Storage-only; call `resumeInjectedRun` to enter the run                                |
| Inspect acknowledged save     | `save-injection.ts`: `withSavedGame`, `readSavedGame`               | `withSavedGame` closes source page first (`{ keepSource: true }` to keep it)           |
| Collect errors on extra pages | `errors.ts`: `failOnRuntimeErrors`                                  | Assert before closing; fixture page is covered automatically                           |

Common gotchas:

- **Debounced saves:** Poll persisted state with `expect.poll`; visible
  navigation does not mean disk/storage write finished. Verify persistence on a
  fresh unseeded page in the same context.
- **Injected cards:** Decks and drafts must use live library IDs as shells
  (e.g. `slash`) and play cards by library title (`hydrateCard` drops unknown
  IDs).
- **Opening hand & battle actions:** Always `await battle.waitForOpeningHand()`
  after entering battle (opening deal briefly renders zero cards). Use
  `BattlePage.endTurn`, `winViaCombat`, `playCardNamed`, or `playFirstCard`;
  never use hidden debug-skip strings.
- **Page objects:** `BattlePage`, `MenuPage`, `DestinationPage`, `RewardPage`,
  `ShopPage`, `MysteryPage`, `CorruptionPage`, `HomesteadPage`, plus
  `expectRunPhase(page, phase)` in
  [`tests/pages/game-stage.ts`](../pages/game-stage.ts).

## Controller-equivalent input

Use [controllerInput](./controller-input.ts) for Steam Input keyboard/mouse
journeys: `reach` navigates with real Tab/F7 and detects focus cycles;
`activate` requires an enabled control before pressing Enter. Target focusable
buttons (not art wrappers), and never use `.focus()` or clicks inside a
keyboard-only segment. [controller-options.ts](./controller-options.ts) is
shared with Electron.

## Tags

- `@critical`: CI gate on every code push (core gameplay, boot, save specs, animation
  and SFX canaries).
- `@slow`: animation canaries and viewport loops (nightly/full tier).
- Untagged tests run only in nightly/full suites. Tags inherit from parent
  `describe` blocks. Combine tags with `{ tag: [a.tag, b.tag] }`, never object
  spread, which silently drops earlier tags.
- **Localization CI:** `@localization-smoke` runs representative
  locales when a push touches localization, feature, app, package, or workflow
  paths; nightly/release cover all shipped locales plus
  `@localization-qa` expanded-English checks on dev source. Set
  `ALCHEMY_LOCALIZATION_LAYOUT_REVIEW=1` (and optionally
  `ALCHEMY_LOCALIZATION_SCREENSHOTS=1`) for layout/screenshot passes.
- **CI artifacts and shard reports:** CI traces the first retry. Browser JSON
  reports last 7 days, but failure diagnostics and Electron artifacts expire after
  1 day, so download them promptly ([workflows](../../.github/workflows/)). Compare at least 3 passing runs
  before claiming a speedup, and inspect nightly/release shard spread with
  `npm run ci:summarize -- --playwright-shards <report-1.json> <report-2.json> ...`.
