---
name: localization
description: Keep Alchemy translations synchronized when changing player-facing UI, game content, generated descriptions, or Steam copy.
---

# AI localization

You can translate and review changed English directly in your current session as part of the implementation task—no external service, API key, human translator, or separate user approval is needed.

## Workflow

- Let English wording settle in the task worktree before translating. Never use em dashes in public-facing text.
- Follow [runtime conventions](../../../Docs/LOCALIZATION.md#runtime-and-ownership) and the [prepare → translate → review → finish workflow](../../../Docs/LOCALIZATION.md#agent-workflow), batching affected messages across shipped locales and reusing unchanged translations.
- During the semantic review pass, check the packet glossary, preserve named placeholders, semantic tags, and Steam tokens verbatim, and watch button or label length in verbose locales (such as German, Russian, and French).
- Run freshness checks before integration. If English changes again (including during integration), refresh the packet and update translations in the task worktree rather than translating inside the integration lock or marking stale wording reviewed.

## Rollout notes

[Qualification](../../../Docs/LOCALIZATION.md#qualification-and-steam) and [language rollout](../../../Docs/LOCALIZATION.md#language-rollout) cover fonts, rendered layouts, save/resume, and advertised Steam support. Having a complete catalog does not by itself enable a new language.
