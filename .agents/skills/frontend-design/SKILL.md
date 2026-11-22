---
name: frontend-design
description: Guidance for designing and reviewing Alchemy player-facing UI, layout, visual polish, copy density, visible behavior fixes, and artwork composition.
license: Complete terms in LICENSE.txt
---

# Alchemy frontend design

Adapted from Anthropic's [frontend-design skill](https://github.com/anthropics/skills/blob/41bbe19d1a1a7eaab5e7bb9050a417e5c6cffc8f/skills/frontend-design/SKILL.md),
revision `41bbe19d1a1a7eaab5e7bb9050a417e5c6cffc8f` (Apache-2.0; [license](./LICENSE.txt)),
tailored to Alchemy's game screens, UI conventions, and visual review tools.

## Helpful context

- **UI conventions & copy**: [Docs/UI.md](../../../Docs/UI.md) owns screen structure and primitives; [show, don't tell](../../../Docs/UI.md#show-dont-tell) covers player-facing copy density.
- **Visual review**: [Docs/UI_VISUAL_REVIEW.md](../../../Docs/UI_VISUAL_REVIEW.md) covers design quality bars and rendered comparison.
- **Preview tools**: use the [managed preview workflow](../../../CONTRIBUTING.md#agent-preview-ownership) (`npm run agent:browser`) or [reproducible scenarios](../../../Docs/UI_VISUAL_REVIEW.md#reproducible-scenarios) (`npm run visual:scenario`) to inspect screens and compare before/after states.
- **Artwork**: see the [asset workflow](../../../Docs/WORKFLOWS-ASSETS.md#art-style-and-generation-prompts) and check artwork at its actual destination size and crop.

## Approach

- Inspect the current rendered screen and reuse existing UI primitives where they fit so changes feel native to Alchemy.
- For interaction changes or mockups, think through the player flow (entry, action, visible feedback, and cancellation or edge cases) and make the result easy to review in the rendered screen.
- Compare candidate changes in matched game states, exercising affected interactions and checking localized layouts where relevant to the change.
- Once player-facing text settles, use the [localization skill](../localization/SKILL.md) to keep translations in sync.
