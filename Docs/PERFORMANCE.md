# Performance profiling

Frame-pacing, hitch, and memory profiling for Alchemy. The target is a smooth
locked **60 FPS** on a 60 Hz display. Targets are advisory bands, never CI push
gates.

For harness errors, start with
[failure-first triage](../scripts/VERIFICATION.md#failure-first-triage). For
guidance on when to optimize code, see
[PerformanceAudit.md](./Audits/PerformanceAudit.md).

## Workflow

```text
Measure → spot slow scenario/phase → perf:trace → optimize → perf:compare
```

### Quick start

```bash
npm run perf -- --electron --seed 9
npm run perf -- --all
npm run perf -- --replay reports/performance/<run>/replay/seeded-discovery.json --electron
npm run perf:trace -- --scenario battle-effects
npm run perf:compare -- reports/performance/<before> reports/performance/<after>
npm run perf -- --help
```

`reports/current-run.md` and `.json` point to the latest report-producing
command. Reports are gitignored evidence; load deep-trace JSON in Chrome
DevTools → Performance → Load profile.

Judge an optimization by repeatable gains above run-to-run noise on identical
workloads, then check neighboring scenarios. Preserve visuals, particle counts,
animation timing, and audio. Rendering changes need matched pixel or parity
checks, and any perceptible visual, audio, or loading change requires explicit
user approval.

## Measurement setup

- **Host coordination:** You can run profiling and its builds locally under
  [Contributing](../CONTRIBUTING.md#what-to-run-when-you-change). On the shared
  Mac, run measurements in the host lane before integrating. `--help` and
  `perf:compare` run anywhere.
- **Builds & editions:** Ordinary runs rebuild the renderer so you never profile
  stale output. Pass `--skip-build` only when intentionally profiling an
  existing build (e.g. iterating on the harness). Keep `ALCHEMY_EDITION`
  consistent ([edition contract](./STEAM_DEMO.md#edition-contract)).
- **Warm-up & repetitions:** Default is 1 unmeasured warm-up + 1 measured run
  per scenario. Use `--electron --cold` to measure cold first use (fresh
  process, no warm-up). If noise clouds a result, add bounded repetitions under
  the same conditions and report the spread instead of cherry-picking the best
  sample.
- **Short smoke override** (harness iteration only, never baselines):

```bash
PERF_MEASURE_MS=8000 PERF_MIN_FRAMES=50 npm run perf -- --scenario battle-end-turn --skip-build
```

## Scenarios and workloads

[performance/catalog.json](../performance/catalog.json) and
`npm run perf -- --help` own scenario IDs, defaults, and sample minimums.

| Selection                           | Workload                                                                                                    |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Default / `--suite seeded`          | One reachable battle via the playthrough engine; pass `--seed <uint32>` to reproduce                        |
| `--scenario campaign-early`         | Fixed Campaign opening battle                                                                               |
| `--all`                             | Fixed realistic journeys from recorded checkpoints                                                          |
| `--suite synthetic --all`           | Isolated stress loops (battle, account, map, shop)                                                          |
| `--suite extreme --all --electron`  | Stress fixtures: `inventory-200`, `large-deck` (60 cards), `combat-feedback-burst` (6 runs)                 |
| `--scenario memory-soak --electron` | Continuous battle/shop/Armory/menu soak without reloads (30 min default; 5 min / 20 cycles in CI discovery) |
| `startup-first-use`                 | Cold-start wall-clock timing (`rendererStartupReadyMs`, `electronLaunchToReadyMs`)                          |
| `battle-art-diag`                   | Opt-in artwork paint diagnosis                                                                              |

Key workload rules:

- **Reachable fixtures & replay:** Seeded discovery builds legal accounts
  (`performance-random-account-v1`) through normal play, records actions and
  named frame segments separately from setup time, and disables Auto End Turn so
  manual inputs are measured. Replays enforce the exact checkpoint and action
  sequence; divergence fails the run.
- **Real audio lifecycle:** Performance runs disable the silent automation flag
  so music, ambience, and SFX allocate and finish normally (Chromium mutes
  speakers). The memory soak requires completed SFX to climb and fails on
  overdue cues or unreleased card/Armory transfers.
- **CI discovery:** dispatch [nightly.yml](../.github/workflows/nightly.yml) with
  `run_performance` (scheduled nights skip it). It rotates modes/heroes and retains seeds and replays. Its Xvfb display validates
  journeys, not desktop GPU FPS.

## Metrics and advisory targets

Collected via `requestAnimationFrame` gaps, `PerformanceObserver` (long tasks,
Event Timing, and diagnostic Long Animation Frames), V8 CDP heap, and Electron
process working sets. Phases (`play-card`, `damage-feedback`, `enemy-turn`,
`draw-hand`) tag slow events by exact start timestamp.

At 60 Hz (~16.7 ms/frame), we use a **20 / 33.3 / 50 / 100 ms** ladder instead
of gating on 16.67 ms (OS/rAF jitter is too noisy):

| Frame gap     | Instantaneous FPS | Feel at 60 Hz             |
| ------------- | ----------------: | ------------------------- |
| ~16.7 ms      |                60 | On time                   |
| >20 ms        |               <50 | Single-frame miss         |
| >33.3 ms      |               <30 | Double miss / visible dip |
| ≥50 ms hitch  |               ≤20 | ~3 missed vsyncs (blip)   |
| ≥100 ms stall |               ≤10 | ~6 missed vsyncs (stall)  |

| Signal            | Continuous motion (scroll / drag / FX) | Transition-heavy (card bursts / end-turn) |
| ----------------- | -------------------------------------: | ----------------------------------------: |
| p95 frame time    |                                 ≤18 ms |                                    ≤20 ms |
| p99 frame time    |                                 ≤20 ms |                                    ≤25 ms |
| p99.9 frame time  |                               ≤33.3 ms |                                    ≤50 ms |
| 1% low FPS        |                                ≥50 FPS |                                   ≥40 FPS |
| 0.1% low FPS      |                                ≥30 FPS |                                   ≥20 FPS |
| Frames >20 ms     |                                    ≤2% |                                       ≤5% |
| Frames >33.3 ms   |                                  ≤0.5% |                                       n/a |
| ≥50 ms hitches    |                                      0 |                                 ≤1 / 30 s |
| ≥100 ms stalls    |                                      0 |                                         0 |
| ≥50 ms long tasks |                                      0 |                                 ≤1 / 30 s |

**Harness failures vs. red targets:** Too few frames, empty samples, missing
startup metrics, interaction errors, replay divergence, or soak failures **fail
the harness** and cannot be used as optimization evidence. Missing an advisory
target only marks the band red.

## Comparing runs and finding slow frames

- **Valid comparisons (`perf:compare`):** Rates are normalized per 30 s so
  unequal durations compare cleanly. Both reports must have valid metrics and
  matching machine/environment metadata (runtime, platform, CPU arch, viewport,
  DPR, refresh rate, trace/cold mode, audio mode, runs per scenario).
- **Per-run timelines:** Every run writes `runs/<scenario>-<run>-sample.json`
  with run-local timestamps, phase marks, long tasks, and input events.
- **Slow-frame evidence (`perf:trace`):** Adds a shortlist table of the 20 worst
  gaps >20 ms (phases crossed, self time by function/source, unaccounted time),
  backed by `-insight.json`. Treat it as a starting shortlist and inspect the
  full trace in DevTools for call stacks, rendering, and off-main-thread work.

## RAM, storage, and bundles

- **Memory profiling:** Every run samples V8 heap and (in Electron) per-process
  working sets every ~1 s; loops and `memory-soak` also capture settled-screen
  snapshots after each cycle without reloads or forced GC. There is no arbitrary
  RAM ceiling (caches legitimately grow as new content loads). Investigate
  monotonic growth across identical cycles, leaked transfers/SFX, or sharp
  process peaks.
- **Storage & bundle budgets:** Use
  `npm run storage:report -- --json reports/storage/baseline.json` for logical
  file baselines without building. Shipping JS and media ceilings live in
  `scripts/lib/verification/bundle-budget.mjs` (`npm run check:bundle`).
- **No quality regressions:** Keep upfront image readiness and warm caches.
  Compression candidates must start from masters, preserve dimensions/alpha/
  timing/loudness, and pass pixel or listening review.

## Caveats and limits

- **Main thread only:** rAF sampling detects main-thread cadence gaps, not GPU
  present timing or uneven updates inside a capped effect loop.
- **Trace overhead:** Trace runs distort FPS; use them to locate work, not for
  headline frame numbers.
- **Same environment only:** Never compare Chromium vs. Electron, or local GPU
  Electron vs. CI SwiftShader/Xvfb. Keep the Electron window visible and focused
  during measurement so focus-gated canvas effects run.
- **60 Hz ceiling:** A 60 Hz panel cannot measure sustained 120+ FPS.
- **Coverage boundaries:** Inventory in a checkpoint does not prove a mechanic
  triggered. Physical audio, GPU presentation, OS suspend/resume, minimum-spec
  hardware, Proton, and Steam Deck require external acceptance.

## Layout

| Path                                                    | Role                                               |
| ------------------------------------------------------- | -------------------------------------------------- |
| `playwright.performance.config.ts`                      | Performance test runtime configuration             |
| `performance/frame-sampler.ts`                          | In-page rAF / longtask / event collector           |
| `performance/metrics.ts`                                | Pure aggregation, targets, and classification      |
| `performance/report.ts`                                 | Filesystem output and summary markdown             |
| `performance/fixtures.ts`                               | Playwright fixtures: warm-up, runs, aggregates     |
| `performance/compare-model.mjs` + `compare-model.d.mts` | Before/after diff and compatibility gates          |
| `performance/cdp-trace.ts` + `trace-insights.ts`        | Deep-trace capture and slow-frame evidence         |
| `performance/battle-setup.ts` + `battle-helpers.ts`     | Deterministic battle bootstrap and interactions    |
| `performance/battle-art-diagnostics.ts`                 | Art failure diagnostics (`MIN_PAINT_PX`)           |
| `performance/scenario-data.ts`                          | Decks and inventories for scenarios                |
| `performance/catalog.json`                              | Scenario and metric registry                       |
| `scripts/run-performance.mjs`                           | CLI entry (`npm run perf`, `npm run perf:compare`) |
| `tests/performance/`                                    | Metrics, compare, and report unit tests (Node)     |
