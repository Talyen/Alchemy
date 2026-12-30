# Current design inputs

Production artwork and audio masters are versioned under `assets/sources/`; importing and
optimization belong to [asset workflows](../WORKFLOWS-ASSETS.md).

The Sound desk consumes [curated mappings](../../scripts/audio-review/curated-manifest.mts) and
[approved cue mappings](./audio-review/approved-choices.json). Usage belongs to
[the audio workflow](../AUDIO.md#sound-desk). Keep these working inputs while their
tools and registration tests consume them.

The [Unique Gear expansion](./unique-gear-expansion.md) is the brief for 16
Uniques that have shipped, with QA cases, first balance results and open retests for
Last Word and Hushweave. [Unique items](../UNIQUE_ITEMS.md) owns their live behavior.

Temporary experiments belong in ignored `output/` or `scratch/`. Keep pending
approval material only while the decision is open. Once selected work is installed,
remove superseded studies and duplicate sources; do not retain design archives.
