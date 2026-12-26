# Agent Discovery

The [repository ownership map](./ARCHITECTURE.md#repository-ownership) is the human starting point. Read known owners directly. Optional lookup returns canonical documentation
ranges and implementation entry points without printing their contents:

```sh
npm --silent run context
npm --silent run context -- src/lib/battle/card-play.ts
npm --silent run context -- --task run-state --task rewards
npm --silent run context -- --diff --json
```

No arguments lists topics. Repeat `--task` to combine topics with path matches in one lookup; duplicate owners are printed once, and unknown topics fail.

Lookup returns focused domain owners alongside applicable run-state, UI, and verification contracts, plus representative visual scenario suggestions (and conditional localization reminders) for recognizable screen/content paths. Lookup only locates owners—it does not claim test coverage, prove a visual scenario covers your edited state, or tell whether a content edit changed player-facing text. For other screens, list scenarios with `npm run visual:scenario -- --list` and use the managed preview as needed.

Find filenames before searching contents, then read relevant sections/symbols and
consumers. Expand as the contract requires; reuse unchanged reads:

```sh
rg --files src/lib/battle -g '*damage*'
rg -n 'dealDamageToEnemy' src/lib/battle
sed -n '<start>,<end>p' Docs/GAME_RULES.md # use the current range from context
```

For a large guide, locate headings before reading prose:
`rg -n '^#{1,3} ' Docs/UI.md`, then read the relevant range and linked contracts.
Always pass `rg` a path, using `.` for the repository root: with no path it
searches stdin, which stays open in agent shells, so the command hangs until its
timeout. Use `rg -l '<pattern>' <owner-directory>` when only filenames are needed;
`rg -n` is for matching lines. Narrow a truncated search rather than repeating it
with a larger dump.

Use explicit Markdown links for maintained file contracts. Inline code such as
`proposed-future-module.ts` is explanatory text and does not promise that a file exists.

No context session or separate search index needs maintaining. Use `npm --silent
run <command>` to omit npm banners from discovery, review and verification.

## Search and review

`rg` respects `.rgignore`, keeping raw media, generated catalogs, asset hashes,
lockfiles, translated locale catalogs and large plan/review records out of
ordinary discovery. Use `rg --no-ignore-dot <pattern> <explicit-path>` when
those files are relevant. Git inventories and asset checks remain complete.

Start mixed checkouts with `npm --silent run review:status`: directory counts show
other work without unrelated filenames. Add paths for task-owned status.

```sh
npm --silent run review:diff -- --summary <task-owned paths>
npm --silent run review:diff -- <task-owned paths>
```

Use `--summary` for large selections: it prints filenames and exact patch ranges
without bodies. Ordinary review previews fitting patches. Both retain the same
selected staged/unstaged patches, complete inventory and patch index under
`reports/agent-diff/`. The footer locates the complete index if terminal rows no
longer fit. Read needed patches with `sed -n '<start>,<end>p' <report>`, in chunks
when large. Summary/status output alone is not a patch review.

`--full` expands generated/media patches and disables exact-move compaction;
terminal output stays bounded, including with `--summary`. Read omitted material
before treating a review as complete.

Review commands never stage files. Explicit task paths are appropriate in mixed
checkouts; omit paths to review the whole dirty set. Review commands do not accept
`--diff`; that selector belongs to owner lookup and verification commands.

## Verification

Use [CONTRIBUTING](../CONTRIBUTING.md#what-to-run-when-you-change) directly for ordinary task checks. Owner lookup locates documentation and representative regression entry points; it does not select or run tests.

[`runs:show`](../scripts/VERIFICATION.md#failure-first-triage) includes primary evidence paths
so a failed run's digest can be opened directly. Compact failure summaries
collapse identical selected lines with occurrence counts and first/last log
locations, preserving space for distinct causes. Minimal environment smoke is not evidence that edited gameplay or integration passed.
