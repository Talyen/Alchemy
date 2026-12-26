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

- **Capture a baseline first**: Inspect the current rendered screen (and any user-supplied markup or screenshots) before editing. Capture a `before` render with `npm run visual:scenario` so you can compare the same screen, seed, and viewport after your change.
- **Simplify before adding**: Reuse existing UI primitives so changes feel native to Alchemy, and follow [show, don't tell](../../../Docs/UI.md#show-dont-tell)—fix layout and hierarchy rather than adding helper text, badges, or extra chrome.
- **Verify the full flow and blast radius**: Think through entry, action, visible feedback, hover/focus/disabled states, and cancellation or edge cases. After editing, compare matched renders, verify that surrounding controls stayed put, exercise affected interactions, and check localized or long-text layouts where relevant.
- **Finish cleanly**: Once player-facing text settles, use the [localization skill](../localization/SKILL.md) to keep translations in sync. Include a screenshot, clip, or concrete view instructions in your handoff, and state clearly if rendering was blocked.
