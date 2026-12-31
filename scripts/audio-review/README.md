# Sound desk

Standalone current/proposed audio auditions. [Audio](../../Docs/AUDIO.md) owns
runtime registration and playback; [asset preparation](../../Docs/WORKFLOWS-ASSETS.md#add-or-replace-sound)
owns installed media. Choices and previews do not change either.

## Prepare and reopen

```sh
npm run audio:review -- --library "/full/path/to/Sounds" --serve
npm run audio:review -- --serve-only
npm run audio:review -- --library "/full/path/to/Sounds" --check
```

Open [localhost:4317](http://127.0.0.1:4317/); stop the server with Ctrl+C.
`--serve` regenerates, while `--serve-only` reopens the last snapshot. Regenerate
after mapping or catalog changes. `--check` validates coverage, selected paths and
hashes without writing previews. Preparing a snapshot requires an explicit
`--library <Sounds directory>`; there is no default external library or background
sync. Production assets use committed `assets/sources/` masters. Use `--port 4318`
when the port is occupied. Keep the port when
reopening to retain browser-local choices. Snapshots under ignored
`reports/audio-review/` are retained by ordinary cleanup; explicit report cleanup
can remove them. See [cleanup](../README.md#cleanup-clean--explicit-reset-prunetransient--expiry).

The server exposes only board files and prepared media, not the library or
repository. If the installed encoder lacks its binary, restore it with
`node node_modules/ffmpeg-static/install.js`.

## Review and export

The Remaining queue shows one undecided mapping; Chosen revisits decisions.

1. Listen to Current, Recommended or an Alternative; listening does not select it.
2. Choose this, Keep current or No sound saves and advances. Skip leaves it undecided.
3. Undo last choice restores the preceding decision and notes.
4. Export before sharing choices or changing browser/port.

Keys 1, 2–5 and 0 keep current, select candidates and choose silence; arrows navigate.
Typing controls ignore these shortcuts. Advancing never plays automatically.
More controls contains preview levels, filters, repeats and automatic advance.
Current sequences omit silent/unused registrations; Your choices labels the
recommendation used for undecided rows.

```sh
npm run audio:review -- --library "/full/path/to/Sounds" --choices '/full/path/to/export.json'
```

Import merges into an ignored snapshot retained by regeneration. Valid browser
choices take precedence. Unknown mapping/candidate IDs reject the entire import;
only choice IDs, notes and review state are imported. Source metadata comes from
the manifest, and the supplied export is never modified.

Auditions stop on replacement, filtering, page hiding or Stop all. Sequences do
not trigger gameplay. Playback/autoplay failures leave the board usable with a
visible error.

## Battle replacement auditions

```sh
npm run audio:review -- --library "/full/path/to/Sounds" --battle-focus --serve --port 4318
```

Focused files and browser choices are separate under `reports/audio-review/battle-focus/`.
Reopen with `--battle-focus --serve-only --port 4318` (browser choices are saved per port); import with `--library "/full/path/to/Sounds" --battle-focus --choices <file>`.
Companion choices also apply to summon cards; enemy abilities use their card cue.
Will-o'-Wisp's Companion row owns its shared decision in the focused queue.

## Identity and evidence

[Families](./families.mts) own ordered recordings, excerpts and rationales. [Actions](./actions.mts)
map game events to families. [Coverage](../../Docs/design/audio-review/coverage.json) owns
content assignments. [Audition sequences](./sequences.mts) schedule cues in seconds. The [approved choices](../../Docs/design/audio-review/approved-choices.json)
group reviewed mappings by the selected library recording, retained cue, or silence.
A summoning card defaults to its Companion’s review family. A separate card assignment can override it.
The approval ledger preserves baseline recordings and registered-but-unused cues. Each original choice
was reviewed with an empty note. Later revisions specify the replacement or silence and its reason. The command entry is `scripts/audio-review.mjs`.
`core.mjs`, `media.mjs` and `server.mjs` in this directory own validation,
conversion and serving. Generated mappings/report files retain source evidence
and provenance; code occurrences alone do not prove execution or licensing.

Every card/Companion needs a focal assignment and battle/UI/stinger registrations
need review rows. Generation decodes both preview levels before publishing and
checks source/output hashes on cache hits. Identical recordings/excerpts share a
conversion while retaining provenance; duration comes from PCM bytes. Missing or
undecodable selected media fails; unselected stale paths are reported separately.
Without `reference/catalog.csv`, selected masters/hashes remain required and
inferred pack/recording names are labeled as such. Malformed catalogs and
conflicting source identities still fail.

Matched levels preserve dynamics at 48 kHz stereo 16-bit PCM; gain/excerpt settings
belong to [media.mjs](./media.mjs), separately from production OGG/MP3 preparation.
Original-level previews apply no gain. Unattributed sources remain unverified
shipping selections. Listen before approving a take, trim, layer or loop seam.
