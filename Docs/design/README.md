# Current design inputs

Production artwork and audio masters are versioned under `assets/sources/`; importing and
optimization belong to [asset workflows](../WORKFLOWS-ASSETS.md).

The Sound desk consumes [curated mappings](../../scripts/audio-review/curated-manifest.mts) and
[approved cue mappings](./audio-review/approved-choices.json). Usage belongs to
[the audio workflow](../AUDIO.md#sound-desk). Keep these working inputs while their
tools and registration tests consume them.

The [Unique Gear expansion](./unique-gear-expansion.md) records the approved
signatures and the QA cases to exercise after the new artwork and effects land.

Temporary experiments belong in ignored `output/` or `scratch/`. Keep pending
approval material only while the decision is open. Once selected work is installed,
remove superseded studies and duplicate sources; do not retain design archives.
