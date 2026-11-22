# Local skill routing

Skills add focused context for specialized workflows; ordinary implementation rarely needs one. [AGENTS.md](../../AGENTS.md#find-the-owner) covers general discovery and [review/handoff](../../AGENTS.md#review-and-handoff).

| When                                                                             | Skill                                           |
| -------------------------------------------------------------------------------- | ----------------------------------------------- |
| Designing or structurally revising a contract across a feature boundary          | [`architect`](./architect/SKILL.md)             |
| Designing or reviewing player-facing UI, layout, visual polish, copy, or artwork | [`frontend-design`](./frontend-design/SKILL.md) |
| Writing or debugging Alchemy Playwright tests, fixtures, or page objects         | [`playwright-e2e`](./playwright-e2e/SKILL.md)   |
| Changing player-facing text, game content wording, or Steam copy                 | [`localization`](./localization/SKILL.md)       |
| Running a requested audit or all audits from `Docs/Audits`                       | [`run-audits`](./run-audits/SKILL.md)           |

Verification follows [CONTRIBUTING](../../CONTRIBUTING.md#what-to-run-when-you-change) directly.

For general implementation routing, see [AGENTS.md](../../AGENTS.md#find-the-owner) — including [asset workflows](../../Docs/WORKFLOWS-ASSETS.md) for generated assets, [boot and loading](../../Docs/ARCHITECTURE.md#boot-and-loading) for route loading, and [Armory write paths](../../Docs/ARMORY.md#write-paths) for gear mutations.
