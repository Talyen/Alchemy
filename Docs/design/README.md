# Current design inputs

Production artwork and audio masters are versioned under `assets/sources/`; importing and
optimization belong to [asset workflows](../WORKFLOWS-ASSETS.md).

The Sound desk consumes [curated mappings](../../scripts/audio-review/curated-manifest.mts),
[content coverage](./audio-review/coverage.json) and
[approved cue mappings](./audio-review/approved-choices.json). Usage belongs to
[the audio workflow](../AUDIO.md#sound-desk). Keep these working inputs while their
tools and registration tests consume them. The [sound inventory](./audio-review/shipped-sound-inventory.md)
is a rights record cited by [third-party notices](../../THIRD_PARTY_NOTICES.md); keep it.

Temporary experiments belong in ignored `output/` or `scratch/`. Keep pending
approval material only while the decision is open. Once selected work is installed,
remove superseded studies and duplicate sources; do not retain design archives.
