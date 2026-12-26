---
name: playwright-e2e
description: Guidance for writing or debugging Alchemy Playwright tests, using its browser fixtures or page objects, and diagnosing E2E failures.
---

# Playwright E2E authoring and debugging

[tests/e2e/README.md](../../../tests/e2e/README.md) is the canonical reference for E2E imports, fixtures, page objects, tags, helpers, and diagnostics.

## Authoring coverage

- Check [choosing browser coverage](../../../tests/e2e/README.md#choosing-browser-coverage) and the [test value policy](../../../CONTRIBUTING.md#test-value-and-coverage-strategy) to make sure a Playwright journey is the right layer for the risk rather than a faster unit or component test.
- Reuse existing fixtures and page objects so specs stay aligned with the rest of the suite. Wait on observable app state or readiness—never paper over races with arbitrary `waitForTimeout` sleeps or weakened assertions.

## Debugging failures

- Start from the failing spec, project, and failure artifact (`test-results/failures/<run-id>/<name>.md` accessibility snapshot/console, or trace) before running a reproduction.
- Inspect the relevant fixture and page object to separate setup/harness issues from actual player-facing regressions.
- When the root cause is unclear, [failure-first triage](../../../scripts/VERIFICATION.md#failure-first-triage) has helpful diagnostic patterns.

## Running tests

- `npm run test:e2e` and `npm run test:e2e:route` default to the **existing preview build**, not current source. To verify live source edits, run `npm run test:e2e:dev -- <spec>` or `PLAYWRIGHT_VITE_MODE=dev npm run test:e2e:route -- <name>`.
- Local browser and Electron tests do not require a separate permission request—follow [CONTRIBUTING.md](../../../CONTRIBUTING.md#what-to-run-when-you-change) for managed runners and resource coordination, and distinguish in your handoff between what you inspected and what you ran.
