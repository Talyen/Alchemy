# Local skill routing

Skills add focused context for specialized workflows; ordinary implementation and contract design rarely need one. [AGENTS.md](../../AGENTS.md#find-the-owner) covers owner routing, cross-boundary contracts and [task lifecycle](../../AGENTS.md#task-lifecycle).

| When                                                                     | Skill                                         |
| ------------------------------------------------------------------------ | --------------------------------------------- |
| Writing or debugging Alchemy Playwright tests, fixtures, or page objects | [`playwright-e2e`](./playwright-e2e/SKILL.md) |
| Changing player-facing text, game content wording, or Steam copy         | [`localization`](./localization/SKILL.md)     |
| Running a requested audit or all audits from `Docs/Audits`               | [`run-audits`](./run-audits/SKILL.md)         |

Visible changes use the owner's shared `design-judgment` skill, installed outside this repository. [UI](../../Docs/UI.md) and [visual review](../../Docs/UI_VISUAL_REVIEW.md) hold Alchemy's own rules and win where they differ.

Verification follows [CONTRIBUTING](../../CONTRIBUTING.md#what-to-run-when-you-change) directly.

For general implementation routing, see [AGENTS.md](../../AGENTS.md#find-the-owner) — including [asset workflows](../../Docs/WORKFLOWS-ASSETS.md) for generated assets, [boot and loading](../../Docs/ARCHITECTURE.md#boot-and-loading) for route loading, and [Armory write paths](../../Docs/ARMORY.md#write-paths) for gear mutations.
