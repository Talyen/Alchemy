# Gameplay simulation

Choose the runner that matches your question:

| Question                                                           | Runner                | Guide                                                |
| ------------------------------------------------------------------ | --------------------- | ---------------------------------------------------- |
| How does a card, loadout, or enemy perform in isolated combat?     | `balance:sim`         | [Balance simulation](#balance-simulation)            |
| Can a full career complete gameplay, progression, and save/resume? | `balance:playthrough` | [Headless careers](#headless-careers)                |
| How do loot and material offers scale with progression?            | `balance:loot`        | [Armory report](./ARMORY.md#loot-progression-report) |

Both combat runners execute production gameplay without React or a browser.
They measure automated policies, not human skill or rendered UI. Local resource
coordination and verification rules live in
[Contributing](../CONTRIBUTING.md#what-to-run-when-you-change).

## Balance simulation

Headless battle simulator for spotting outlier cards, heroes, enemies, talents,
companions, trinkets, gear, and affixes across Early, Mid, and Late tiers.
Outputs `reports/balance-findings.html` (plus JSON) and `reports/balance-full/`.

### Commands

```sh
npm run balance:sim                # Exploratory sweep
npm run balance:sim:full           # Larger samples for tuning decisions
npm run test:balance               # Fast, side-effect-free report verification

# Resumable local batching (default 10 groups per run; repeat until complete)
ALCHEMY_BALANCE_MODE=full npm run balance:sim:batch

# Supervised local full sweep across successive host-lane leases
ALCHEMY_BALANCE_MODE=full ALCHEMY_BALANCE_FINDINGS_CAP=500 npm run balance:sim:supervise
```

### Environment options

Numeric options must be positive integers; invalid values fail fast before
writing reports.

| Variable                                                                                   | Purpose                                                                                          |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| `ALCHEMY_BALANCE_MODE`                                                                     | `full` for tuning-grade sample counts                                                            |
| `ALCHEMY_BALANCE_ITERATIONS` / `ALCHEMY_BALANCE_DECK_SEEDS`                                | Override iterations per scenario or class-deck seed count                                        |
| `ALCHEMY_BALANCE_POLICY`                                                                   | `random-playable` (default), `greedy-effective-damage`, `greedy-damage`, or `defensive-random`   |
| `ALCHEMY_BALANCE_LOADOUT`                                                                  | `bare` for kit + tree-order talents + talent-point HP only (no Homestead/Gear/Trinkets)          |
| `ALCHEMY_BALANCE_PACING`                                                                   | `off` / `0` / `false` to measure raw kits without hidden fight pacing                            |
| `ALCHEMY_BALANCE_FINDINGS_CAP`                                                             | Max findings in the summary (default `100`)                                                      |
| `ALCHEMY_BALANCE_BATCH_GROUPS` / `ALCHEMY_BALANCE_BATCH_MS` / `ALCHEMY_BALANCE_CHECKPOINT` | Batch group cap (default `10`), soft time limit, and checkpoint dir (`reports/balance-batches/`) |

### Resumable sweeps and CI sharding

- **Local batching (`balance:sim:batch`):** Checkpoints completed groups and
  partial paired variants atomically under `reports/balance-batches/`, writing
  the final report to `reports/balance-batches/report/`. Changing source,
  edition, or options requires a fresh checkpoint. Only one process may use a
  checkpoint at a time; inspect the PID before removing a stale `.lock` or
  `.supervisor.lock`.
- **Local supervisor (`balance:sim:supervise`):** Acquires 5-minute host-lane
  leases (4-minute soft batch deadline) until complete, stopping after 3 leases
  with no checkpoint progress.
- **Hosted CI (`Full balance sweep`):** Manually dispatched 8-shard workflow
  (14-day shard checkpoints, 30-day final report). Resume a partial run by
  passing its run ID on the same commit. Optional `verify_unsharded` cross-checks
  the merged JSON byte-for-byte against an unsharded run.

### Reading balance results

- **RNG and autoplay:** Combat uses seeded `world` RNG; policy decisions use a
  separate RNG stream so replaying decisions reproduces outcomes. Live autoplay
  scoring in `src/lib/battle/autoplay-policy.ts`, with its weights in
  `autoplay-weights.ts`, is game-design owned and imported directly so reports match the live skill floor.
- **Paired sweeps (`report-sweeps.ts` / `report-sweep-runner.ts`):** Hold hero,
  enemy, depth, tier, seed, and iterations fixed while varying one deck, talent,
  Trinket, or Gear item.
- **Talent comparisons are screening heuristics:** Full-tree and per-talent
  probes are not additive, exclude economic-only talents, and are not
  statistical significance tests. Inspect raw win rates, sample sizes, and turn
  deltas, and confirm candidates with extra seeds and mechanics tests before
  tuning.
- **Synthetic Alchemist preset:** Isolated battles give Alchemist two free
  mixed Potions and skip run economics. Use headless careers to judge Alchemist
  progression before changing shared cards.
- Exact presets and methodology live in [src/lib/balance/](../src/lib/balance/).

## Headless careers

Runs complete multi-run careers in Node through production commands (battle,
map, rewards, shops, mysteries, corruption, Homestead, talents, Armory). Each
career runs in a fresh child process with its own isolated game session,
ephemeral persistence, and deterministic clocks/IDs.

### Commands

```bash
npm run balance:playthrough -- --seeds 1,2,3 --runs 2
npm run balance:playthrough -- --hero wildcard --mode wildwood --fixture unlocked-v1 --horizon 4 --runs 1
npm run balance:playthrough -- --hero wizard --difficulty difficulty-3 --fixture unlocked-v1 --runs 1
npm run balance:playthrough:replay -- --bundle reports/playthrough/career-0-1.json
npm run balance:playthrough:compare -- --manifest reports/baseline/playthrough.json --baseline reports/baseline/playthrough.json --out reports/comparison
npm run test:playthrough
```

### Outputs, options, and fixtures

- **Read the summary first:** Runs write to `reports/playthrough/` (replays to
  `-replay/`, comparisons to `-comparison/`, or custom `--out`). Start with
  `agent-summary.md` / `.json`; full career JSON and append-only action journals
  are forensic artifacts.
- **Key options:** `--hero`, `--mode` (`campaign`, `labyrinth`, `wildwood`),
  `--difficulty` (`difficulty-1/2/3`), `--runs` (default `2`), `--seeds`,
  `--horizon` (default `12` rooms for endless modes), `--max-steps` (`10000`),
  `--max-turns` (`100`), `--timeout` (`120` s local watchdog; none in CI),
  `--save` (start all seeds from one save snapshot), `--manifest` (rerun a prior
  report's exact config), and `--resume-at` (reload acknowledged bytes after an
  action). Budget exhaustion fails as incomplete, not defeat; reaching an
  endless horizon invokes End Run.
- **Policies:** `--policy` (`archetype`, `random`, `minimalist`) and
  `--combat-policy` (`greedy-effective-damage` default, `greedy-damage`,
  `defensive-random`, `random-playable`). Policy and crafting RNG stay separate
  from gameplay RNG; observation never advances RNG. Heuristics live in
  [draft-policy.ts](../src/app/playthrough/draft-policy.ts) (Wildcard favors a
  reusable attack/defense base + 1 Companion),
  [combat-policy.ts](../src/app/playthrough/combat-policy.ts) (preserve unused
  consumables, avoid lethal self-costs, avoid infinite turtling),
  [brewing-policy.ts](../src/app/playthrough/brewing-policy.ts), and
  [brewing-offers.ts](../src/app/playthrough/brewing-offers.ts) (following
  [brewing rules](./GAME_RULES.md#brewing-and-transmutation)).
- **Targeted fixtures:** `unlocked-v1` (all heroes/modes unlocked),
  `economy-v1` (resources, a Companion, and a Knight weapon for Homestead/Gear),
  `crafting-v1` (`economy-v1` plus a Sprig of Growth), `trinket-v1` (`economy-v1`
  plus an equipped Companion's Collar and an Oathkeeper), and `victory-v1`
  (defeated final boss for victory settlement). Fixture runs
  are labeled **targeted** and never prove fresh-save earned progression.

### Brewing ablations and comparisons

New CLI careers default to `--brewing on` (omitted settings in legacy manifests
keep the legacy non-brewing actor). Run a paired ablation with
`--comparison brewing`:

```bash
npm run balance:playthrough -- --hero alchemist --fixture unlocked-v1 --seeds 42,137 --runs 3 --brewing off --out reports/alchemist-off
npm run balance:playthrough -- --manifest reports/alchemist-off/playthrough.json --brewing on --baseline reports/alchemist-off/playthrough.json --comparison brewing --fixture unlocked-v1 --out reports/alchemist-on
```

- `--comparison brewing` allows only the on/off flag to differ while enforcing
  identical code, manifest, saves, seeds, budgets, and policies. Incomplete
  careers are excluded.
- Metrics use paired career means and standard errors (since battles within a
  career are correlated). `firstVictoryRunCensored` records careers with no
  victory as `runs + 1`.
- Summaries track shop/campfire visits, eligible/affordable/beneficial checks,
  committed uses, spending, and decline reasons (capped at 512 visits and 32
  decisions per visit).

### Evidence and limits

- **What it verifies:** Production command invariants, save/resume round-trips
  (including mid-combat resume in a fresh process), autosave completion gates,
  rejection paths (stale cards, duplicate rewards, unaffordable buys), rollback
  vs. post-commit failure capture, and exact journal replay.
- **Telemetry limits:** Card counters track **decision opportunities**, not
  distinct draws or passive-item triggers. Unreached mechanics or declined
  services are coverage distinctions, not proof of hero weakness or passing
  tests.
- **Not covered here:** UI wiring, animations, accessibility, real-time clocks,
  and physical disk or Steam Cloud storage durability (all covered by their own
  suites).

### Owners and verification

Integration lives in `src/app/playthrough/` (Node-only, never imported by the
app entry point):

- `actor.ts`: observation lifecycle and choice catalog
- `career.ts`: ordered observation, choice, journal, execution, and replay loop
- `career-evidence.ts`: battle, card, and run evidence + state checks
- `career-persistence.ts`: ephemeral save transport, state digests, autosave
  acknowledgement, and resume

Production commands (`battle-start-commands.ts`, `battle-commands.ts`),
autosave (`src/app/autosave-lifecycle.ts`), Armory mutations, and save schemas
remain with their existing owners.

`npm run test:playthrough` runs the correctness suite in Node
(`vitest.playthrough.config.ts`, excluded from full Vitest). The
[playthrough workflow](../.github/workflows/playthrough.yml) runs that suite
plus a fixed 2-seed career sweep on PRs and manual dispatches.
