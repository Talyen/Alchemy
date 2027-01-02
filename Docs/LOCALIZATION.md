# Localization

English is Alchemy's authoritative text. The shipped language registry lives in
`src/lib/localization/locales/languages.json` (English, German, Simplified
Chinese, Russian, Spanish-Spain, Brazilian Portuguese, Japanese, and French).

AI coding agents translate and review changed messages as part of normal task
work. There is no external translation service, API key, or runtime network
request.

## Agent workflow

Use the [localization skill](../.agents/skills/localization/SKILL.md) whenever
player-facing text changes. Iterate freely on English copy in your worktree
first, then translate once after wording settles. Verification rules live in
[CONTRIBUTING](../CONTRIBUTING.md#what-to-run-when-you-change).

1. **Prepare a packet:** Run `npm run i18n:prepare -- <task-file.json>`
   (default: `reports/localization/tasks.json`). This extracts English,
   refreshes derived outputs, and writes pending canonical messages plus a
   scoped glossary. Re-running the same path preserves matching drafts and
   writes a timestamped `.bak` before overwriting.
2. **Translate and review:** Edit only `results` (plain strings for ordinary
   messages; `forms` map only for plurals). Do a separate semantic review pass
   checking negation, actor, timing, conditions, quantities, permanence,
   glossary consistency, and preserved placeholders/tags/Steam tokens.
3. **Apply and validate:** Run
   `npm run i18n:finish -- <task-file.json> --reviewed`. It validates every
   locale atomically (hashes, placeholders, tags, plurals), applies the batch,
   regenerates outputs, and runs freshness, font, and export checks.

Use straight apostrophes (`'`) and no em dashes in every language. Extraction and
translation validation reject curly apostrophes and em dashes.

Useful helpers:

- `npm run i18n:status -- <task-file.json>` checks packet freshness and
  structure without modifying files.
- `i18n:extract`, `i18n:tasks`, `i18n:apply -- <file> --reviewed` (after semantic
  review), and `i18n:check` remain available for partial updates and diagnosis.
- Checks, builds, and integration never call a model or edit translations. If
  integration pulls in new English changes, refresh the packet and finish it in
  your task worktree before retrying.

## Runtime and ownership

- **Core & selection:** `src/lib/localization/runtime.ts` owns the
  framework-free i18next core; `src/components/localization.tsx` supplies React
  hooks and movable UI slots. Language selection order: local override → Steam
  per-game language → system/browser locale → English. The override is
  device-local (outside Steam Cloud; Reset Options returns to Automatic; Clear
  Save Data preserves it). Switching languages never remounts the app or mutates
  run state.
- **React usage:** Call `const i18n = useGameTranslation()`, use `i18n.text` /
  `i18n.displayText` in components, wrap helper calls in
  `i18n.read(() => helper(...))`, and include `i18n` in memo dependencies so
  React Compiler tracks language changes. Global readers are rejected inside
  components. Translate catalog names before interpolating them (so a German
  `Stab` is never re-translated as the English attack), and use `GameMessage`
  for sentences with movable React slots.
- **Numbers, sorting, and diagnostics:** Use
  `formatLargeAmount(amount, i18n.locale)` for resource counts (compaction
  starts at 100,000). Inspection sorts titles with the active locale collator
  and a stable tie-breaker. The Error Log localizes UI labels and timestamps but
  keeps raw exceptions, stack traces, and exported diagnostics untranslated.
- **Extraction & card descriptions:** Use descriptive explicit IDs for new UI
  messages and keep them stable when rewording. Structured card descriptions
  keep stable effect/magnitude IDs and keyword tags independent of translated
  wording, preserving corruption/distillation marks across reordered slots and
  falling back to English on legacy wording without losing effects.
- **Compiled runtime asset:** Authored locale files store one canonical JSON
  line per entry; `i18n:extract` / `catalog-format.mjs` expand aliases into a
  single bundled runtime JSON (loaded locally under `alchemy://app`, with
  English fallback) and a smaller website catalog, verified by SHA-256 digest
  and rebuilt in `.cache/localization/` when missing.

## Qualification and Steam

### Bundled CJK and Cyrillic fonts

Chinese, Japanese, and Russian ship bundled Noto Sans SC, Noto Sans JP, and
Noto Sans variable font subsets (with OFL licenses). `i18n:check` reads actual
glyph tables and blocks integration if any catalog character is missing.
Regenerate fonts explicitly when new glyphs are added:

```sh
npm run i18n:fonts
npm run i18n:check
```

On macOS/Linux, `i18n:fonts` prepares a pinned Python/fontTools environment
automatically (or honors `ALCHEMY_FONT_PYTHON`); on Windows, provide Python with
the pinned fontTools version. Downloads are commit-pinned and SHA-256 verified
(pass `--source-dir <dir>` for offline regeneration; see
[fontTools subset docs](https://fonttools.readthedocs.io/en/latest/subset/index.html)).

### Rendered and demo acceptance

Expanded English is a dev-only layout QA tool. Production acceptance suites live
in [localization-gameplay.spec.ts](../tests/e2e/specs/localization-gameplay.spec.ts),
[localization-demo.spec.ts](../tests/e2e/specs/localization-demo.spec.ts), and
[tests/electron/localization-demo.spec.ts](../tests/electron/localization-demo.spec.ts)
(see [E2E tags](../tests/e2e/README.md#tags) and
[workflows](../.github/workflows/) for CI scheduling).

```sh
# Focused layout + screenshot review at minimum viewport and max sizing
ALCHEMY_LOCALIZATION_LAYOUT_REVIEW=1 ALCHEMY_LOCALIZATION_SCREENSHOTS=1 \
  npm run test:e2e:dev -- tests/e2e/specs/localization.spec.ts tests/e2e/specs/localization-gameplay.spec.ts --workers=1

# Demo localized browser + Electron acceptance
ALCHEMY_EDITION=demo npm run build:desktop
ALCHEMY_EDITION=demo ALCHEMY_LOCALIZATION_LAYOUT_REVIEW=1 \
  npm run test:e2e -- tests/e2e/specs/steam-demo.spec.ts tests/e2e/specs/localization-demo.spec.ts
ALCHEMY_EDITION=demo PLAYWRIGHT_ELECTRON_FULL=1 \
  npm run test:ship:desktop -- tests/electron/localization-demo.spec.ts

# Packaged Electron Options review for one locale
npm run build:desktop
ALCHEMY_LOCALIZATION_LAYOUT_REVIEW=1 ALCHEMY_LOCALIZATION_REVIEW_LOCALE=zh-Hans npm run test:ship:desktop
```

Add `ALCHEMY_LOCALIZATION_EXHAUSTIVE=1` locally to test every shipped locale
plus English. Demo promo artwork captions are tracked in
`scripts/assets/demo-promo-copy.json` (`i18n:check` flags stale captions;
regenerate and prepare localized artwork via the
[asset workflow](./WORKFLOWS-ASSETS.md)).

### Steam store copy and Rich Presence

- `steam/store-copy.source.json` owns draft full/demo store copy; extraction
  generates `steam/localized-store-copy.json` and `steam/rich-presence.vdf`
  (prepared assets; generating them does not publish anything).
- Real Steam install, update, and per-game language selection require registered
  full/demo App IDs on Windows (App ID 480 and isolated Electron profiles cannot
  qualify them).
- Configure interface languages, localized store copy, and Rich Presence
  separately for both App IDs before advertising a language (see
  [Valve's localization guide](https://partner.steamgames.com/doc/store/localization)
  and
  [Rich Presence guide](https://partner.steamgames.com/doc/api/ISteamFriends#richpresencelocalization)).

## Language rollout

Keep candidate languages disabled until catalogs, AI semantic review, fonts,
save/resume, rendered layouts, and real Steam/Windows checks all pass. Note that
Spanish-Latin America and European Portuguese are separate locales not covered
by Spanish-Spain and Brazilian Portuguese.
