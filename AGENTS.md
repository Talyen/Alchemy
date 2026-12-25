# Alchemy Agent Rules

Alchemy is a fantasy roguelite deckbuilder. Use plain language and player-facing names; include code details when useful.

## Task lifecycle

- Isolate task work in a worktree from the original workspace: `node scripts/agent-worktree.mjs create|status|integrate|finish --task <slug>` (never bypass `integrate`; see [worktree & Git safety](./scripts/README.md#worktree--git-safety)).
- Read current `main` from `.worktrees/integration`. Run `npm ci` only when dependencies change.
- Verify in the task checkout using [CONTRIBUTING](./CONTRIBUTING.md#what-to-run-when-you-change) (lightweight task gate by default; follow resource coordination rules for heavier local runs).
- Commit only task-owned paths using Conventional Commits and the `User-Facing` trailer ([release policy](./Docs/RELEASE.md#patch-notes-and-commit-messages)).
- `integrate` merges `main`, validates, and cleans up the worktree automatically (`--keep-worktree` retains it; `finish` retries blocked cleanup).
- Preserve unrelated work in every checkout.
- For a UI follow-up, inspect any supplied markup directly. Compare the same screen, seed and viewport after the edit. Check the requested change and the surrounding controls that should stay put.
- For performance work, measure a representative slow interaction first. Repeat it under the same conditions and report the before and after numbers alongside any change in behavior.

## Shipping

The owner has approved shipping finished work for every task. Commit, merge into `main`, push `main` and clean up without asking, and don't end by offering to. This is explicit permission to push `main`, including from a session that starts on an assigned branch.

- Ship once the task's checks pass. Hold when the owner says to wait, the work is unfinished, or it would break existing saves.
- With the worktree layout, use `integrate`, then push from the dedicated main checkout. In a cloud session or other single checkout, commit on the assigned branch, fetch, merge `origin/main` if it moved and rerun the checks, then run `git push origin HEAD:main`.
- Check the CI run for the pushed commit. If your change broke it, fix it or revert the commit, then push again.
- Delete the worktrees and branches you created once they are merged. Open a pull request only when the owner asks for one.
- Ask before force-pushing, rewriting pushed history, or deleting unmerged work you didn't create. Public releases, publication and store changes still require an explicit request.
- Report what shipped in a line or two.

## Find the owner

- [Run state/persistence](./Docs/RUN_STATE.md), [run/save workflows](./Docs/RUN_WORKFLOWS.md), [save compatibility](./src/features/alchemy/shared/storage/MIGRATIONS.md).
- [Architecture/controllers/boot](./Docs/ARCHITECTURE.md), [screen workflows](./Docs/WORKFLOWS.md).
- [Content](./Docs/CONTENT_AUTHORING.md), [battle rules](./Docs/GAME_RULES.md), [effect handlers](./src/lib/game-data/effects/BATTLE_HANDLERS.md).
- [Assets](./Docs/WORKFLOWS-ASSETS.md), [Gear](./Docs/ARMORY.md), [unique items](./Docs/UNIQUE_ITEMS.md).
- [UI](./Docs/UI.md), [audio](./Docs/AUDIO.md), [performance](./Docs/PERFORMANCE.md).
- [Verification/tests](./CONTRIBUTING.md), [commands](./Docs/COMMANDS.md), [publishing](./Docs/RELEASE.md), [Steam demo](./Docs/STEAM_DEMO.md).
- Cross-boundary contracts (capability ports, store schemas, persistence contracts, screen-controller props): extend the existing owner unless a distinct consumer or invariant needs a new boundary; type valid states around how consumers read, write and handle failure; make async completion, cancellation and stale-callback ownership explicit; follow [MIGRATIONS.md](./src/features/alchemy/shared/storage/MIGRATIONS.md), [command atomicity](./Docs/RUN_STATE.md#command-atomicity) and [transaction lifetime](./Docs/RUN_STATE.md#transaction-reads-and-lifetime); update owner and consumers together.
- Otherwise, use `npm --silent run context`, [Agent discovery](./Docs/AGENT_DISCOVERY.md), or the [documentation map](./README.md#documentation).
- Always give `rg` a path (`.` for the root); without one it waits on stdin in agent shells until timeout.

## High-risk invariants

- Keep every shipped language in sync for player-facing text changes (use [localization](./.agents/skills/localization/SKILL.md) after finalizing wording). Never use em dashes in public-facing text.
- Visually review rendered UI changes with `npm run agent:browser` ([visual review](./Docs/UI_VISUAL_REVIEW.md), [UI copy conventions](./Docs/UI.md#show-dont-tell)). When making any visual change, show a screenshot, video clip, or link/instructions to run and view the change locally.
- Outside `shared/stores/`, mutate run state through capability ports, intent commands, `dispatchRunSessionCommand()`, and `run-session-write-port.ts` ([examples](./Docs/RUN_STATE.md#common-implementation-paths)).
- Pass run/battle controllers through route/shell props. Only `AppScreenChromeProvider` and `CardDescriptionProvider` are allowed providers; presentation state may use `ui-store`.
- `BattleState` is immutable. Gameplay uses seeded `world` RNG and `Math.round` for combat magnitudes. Shared tuning belongs in `src/lib/game-constants/`; content magnitudes stay with definitions.
- `descriptionLines` must match effects. Grant run materials through `awardMaterialsDuringRun()`.
- Update persistence schemas, defaults, hydration, and fixtures together. Current-format resume must work; restart or exit incompatible battles.
- Screens are statically imported and art is eager. Generated barrels are outputs: edit the manifest and regenerate.
- Keep I/O, clocks, and RNG at seams. Cosmetic UI RNG uses `useState(() => ...)`, never `Math.random()` in render.
