# Shipped sound-effect inventory

December 1, 2026 snapshot, taken before the December 26 stereo replacements. The
[sound registry](../../../scripts/assets/sound-assets.mjs) then had **91 distinct
effects**, each with one OGG and one matching MP3 fallback in `public/sounds/`.
The registry now has 103. Its 48 `stereo-*` effects are **not covered below**, and
36 effects listed below no longer ship. [Selected stereo effects](../../AUDIO.md#selected-stereo-effects)
records the known sources of the new mixes. The owner confirmed the rights to use all
current sounds, including these, on December 29, 2026.
The fallback uses the same basename and
source. The 16 music tracks are listed separately in the
[canonical rights record](../../../THIRD_PARTY_NOTICES.md#music-source-links).
The 69 checked boss-idle MP4 assets contain no audio streams.

On December 1 the owner confirmed that every effect and music track in this
snapshot is permitted for commercial use. The labels here record how far each source can be traced in the
repo. See the [rights record](../../../THIRD_PARTY_NOTICES.md#asset-provenance-register)
for the scope of that confirmation.

## Source evidence

The [sound approval ledger](./approved-choices.json) has 41 historical asset
rows. Thirty-six match a target in this snapshot, and 35 also match its raw path.
The rock-impact target keeps a historical Sonniss reference from an earlier
source path. Its registry now points to a shared revision. Five historical
targets are outside this snapshot.

| Evidence in the repository   | Current effects | What it records                                                                                                                                                                                 |
| ---------------------------- | --------------: | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Sonniss archive reference    |              14 | The same target and raw path have a sound-desk archive pointer, a library filename and an original hash. The referenced archive was unavailable in this checkout for an independent file match. |
| Historical archive reference |               1 | The target still exists and the current raw path differs. The earlier archive reference applies to the prior path.                                                                              |
| Filename clue                |              10 | Backed by a review record. Three records identify a possible pack by name. The other clues are retained in the sound approval ledger.                                                           |
| Local excerpt record         |              11 | The review ledger records the local excerpt and processing, with no verified upstream catalog.                                                                                                  |
| Registry path                |              55 | The tracked raw source and shipping target are known, with no matching asset row in the review ledger.                                                                                          |

Sonniss publishes commercial synchronization terms for sounds obtained through
its GDC bundles. Use the agreement that applies to the actual acquisition when
an archive match becomes available. [Sonniss GDC bundle license](https://sonniss.com/gdc-bundle-license/)
· [Bundle archive](https://sonniss.com/gameaudiogdc/)

## Per-effect source map

Paths in each table are relative to the identified folder under
`assets/sources/Sounds/Game Sources/`. The shipping names are relative to
`public/sounds/`. For recorded library filenames, hashes and processing, look
up the shipping name in the [sound approval ledger](./approved-choices.json).

### Alchemy approved excerpts (35)

`Projects/Alchemy/Sound Effects/approved/`

| Shipping OGG                                                                 | Tracked raw path within folder                                               | Source evidence                                                    |
| ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| `armor-gain-leather-rustle-ba8ddcf0-0-930.ogg`                               | `armor-gain-leather-rustle-ba8ddcf0-0-930.wav`                               | Filename suggests Double Trouble Audio, Medieval Armor and Impacts |
| `atmo-eerie-cave-water-drips-emptyness-howling-f2038732-0-12000.ogg`         | `atmo-eerie-cave-water-drips-emptyness-howling-f2038732-0-12000.wav`         | Sonniss archive reference                                          |
| `battle-focus-arcane-metal-01-5abcc0c6-250-1500.ogg`                         | `battle-focus-arcane-metal-01-5abcc0c6-250-1500.wav`                         | Filename clue                                                      |
| `battle-focus-church-choir-dm-a47d5cbc-0-1500.ogg`                           | `battle-focus-church-choir-dm-a47d5cbc-0-1500.wav`                           | Filename clue                                                      |
| `battle-focus-church-choir-dm-a47d5cbc-0-2500.ogg`                           | `battle-focus-church-choir-dm-a47d5cbc-0-2500.wav`                           | Filename clue                                                      |
| `battle-focus-illusion-mystery-magical-water-44c5b75b-0-1500.ogg`            | `battle-focus-illusion-mystery-magical-water-44c5b75b-0-1500.wav`            | Filename clue                                                      |
| `battle-focus-magic-generic-haunted-old-grimoire-open-f8eb7607-280-1500.ogg` | `battle-focus-magic-generic-haunted-old-grimoire-open-f8eb7607-280-1500.wav` | Filename clue                                                      |
| `battle-focus-magspel-cast-casting-buff-hy-pc-6b612bab-50-1500.ogg`          | `battle-focus-magspel-cast-casting-buff-hy-pc-6b612bab-50-1500.wav`          | Filename clue                                                      |
| `battle-focus-purge-01-ef2ba588-0-1500.ogg`                                  | `battle-focus-purge-01-ef2ba588-0-1500.wav`                                  | Filename clue                                                      |
| `bleed-tick-soft-wet-impact-299cd309-0-850.ogg`                              | `bleed-tick-soft-wet-impact-299cd309-0-850.wav`                              | Filename suggests Timothy McHugh, Gorification HD                  |
| `bow-attack-01-626d2d6d-0-3000.ogg`                                          | `bow-attack-01-626d2d6d-0-3000.wav`                                          | Local excerpt record                                               |
| `bow-attack-02-d2ecb917-0-3000.ogg`                                          | `bow-attack-02-d2ecb917-0-3000.wav`                                          | Local excerpt record                                               |
| `bread-curst-bite-mouth-close-chew-crunch-vari-fefd384f-0-1440.ogg`          | `bread-curst-bite-mouth-close-chew-crunch-vari-fefd384f-0-1440.wav`          | Sonniss archive reference                                          |
| `burning-house-t4-fire-low-intensity-with-crac-69b70331-0-12000.ogg`         | `burning-house-t4-fire-low-intensity-with-crac-69b70331-0-12000.wav`         | Sonniss archive reference                                          |
| `clothing-movement-01-786d2b95-0-1572.ogg`                                   | `clothing-movement-01-786d2b95-0-1572.wav`                                   | Local excerpt record                                               |
| `crystal-bulwark-soft-cast-4ab78de8-0-1600.ogg`                              | `crystal-bulwark-soft-cast-4ab78de8-0-1600.wav`                              | Local excerpt record                                               |
| `dark-spell-life-tap-03-dd1d0dd1-0-2754.ogg`                                 | `dark-spell-life-tap-03-dd1d0dd1-0-2754.wav`                                 | Sonniss archive reference                                          |
| `dice-roll-01-b4d30a6d-0-430.ogg`                                            | `dice-roll-01-b4d30a6d-0-430.wav`                                            | Local excerpt record                                               |
| `efx-int-mutt-growl-42-b-ef1caab1-0-2443.ogg`                                | `efx-int-mutt-growl-42-b-ef1caab1-0-2443.wav`                                | Sonniss archive reference                                          |
| `fireball-02-e587c4fa-0-3000.ogg`                                            | `fireball-02-e587c4fa-0-3000.wav`                                            | Local excerpt record                                               |
| `grand-piano-chime-positive-e36bc9a2-0-979.ogg`                              | `grand-piano-chime-positive-e36bc9a2-0-979.wav`                              | Local excerpt record                                               |
| `hand-to-hand-combat-body-hits-deep-punch-02-2265fdc2-0-208.ogg`             | `hand-to-hand-combat-body-hits-deep-punch-02-2265fdc2-0-208.wav`             | Sonniss archive reference                                          |
| `harpsichord-chime-positive-f88163a6-0-1144.ogg`                             | `harpsichord-chime-positive-f88163a6-0-1144.wav`                             | Local excerpt record                                               |
| `harpsichord-negative-quick-fd60821c-0-1146.ogg`                             | `harpsichord-negative-quick-fd60821c-0-1146.wav`                             | Local excerpt record                                               |
| `ice-impact-debris-heavy-single-fienup-015-sis-3d39507f-0-1413.ogg`          | `ice-impact-debris-heavy-single-fienup-015-sis-3d39507f-0-1413.wav`          | Sonniss archive reference                                          |
| `ilmarinen-blacksmith-forge-hammer-anvil-strik-0f11505a-0-432.ogg`           | `ilmarinen-blacksmith-forge-hammer-anvil-strik-0f11505a-0-432.wav`           | Sonniss archive reference                                          |
| `lightning-impact-ac84ed8a-0-2000.ogg`                                       | `lightning-impact-ac84ed8a-0-2000.wav`                                       | Local excerpt record                                               |
| `liquids-gingerbeer-pour-plop-gurgling-fizzy-e-79e9e572-0-4000.ogg`          | `liquids-gingerbeer-pour-plop-gurgling-fizzy-e-79e9e572-0-4000.wav`          | Sonniss archive reference                                          |
| `magic-ice-whoosh-ice-bloc-debris-01-2eb4176c-0-2352.ogg`                    | `magic-ice-whoosh-ice-bloc-debris-01-2eb4176c-0-2352.wav`                    | Sonniss archive reference                                          |
| `monster-bite-3-7193d1d8-0-1339.ogg`                                         | `monster-bite-3-7193d1d8-0-1339.wav`                                         | Sonniss archive reference                                          |
| `music-box-level-complete-062b379c-0-4197.ogg`                               | `music-box-level-complete-062b379c-0-4197.wav`                               | Local excerpt record                                               |
| `plate-mail-gear-movement-fcea0d3b.ogg`                                      | `plate-mail-gear-movement-fcea0d3b.wav`                                      | Filename suggests GameMaster Audio, Footstep and Foley Sounds      |
| `texture-whoosh-02-fast-02-1c520254-0-835.ogg`                               | `texture-whoosh-02-fast-02-1c520254-0-835.wav`                               | Sonniss archive reference                                          |
| `weapon-impact-parry-01-1b12234a-0-922.ogg`                                  | `weapon-impact-parry-01-1b12234a-0-922.wav`                                  | Sonniss archive reference                                          |
| `wood-breaking-cracking-snapping-breaking-peel-d8b1cf2e-0-1333.ogg`          | `wood-breaking-cracking-snapping-breaking-peel-d8b1cf2e-0-1333.wav`          | Sonniss archive reference                                          |

### Alchemy curated sounds (5)

`Projects/Alchemy/Sound Effects/curated/`

| Shipping OGG             | Tracked raw path within folder | Source evidence |
| ------------------------ | ------------------------------ | --------------- |
| `coins-gather-quick.ogg` | `coins-gather-quick.ogg`       | Registry path   |
| `punch-3.ogg`            | `punch-3.ogg`                  | Registry path   |
| `squelching-4.ogg`       | `squelching-4.ogg`             | Registry path   |
| `swipe.ogg`              | `swipe.ogg`                    | Registry path   |
| `whoosh-1.ogg`           | `whoosh-1.ogg`                 | Registry path   |

### Alchemy production sounds (14)

`Projects/Alchemy/Sound Effects/`

| Shipping OGG               | Tracked raw path within folder             | Source evidence |
| -------------------------- | ------------------------------------------ | --------------- |
| `buff-pickup-1.ogg`        | `magic/support/buff_pickup_04.wav`         | Registry path   |
| `card-fan.ogg`             | `cards/hand/card_fan.wav`                  | Registry path   |
| `denied-03.ogg`            | `interface/feedback/denied.wav`            | Registry path   |
| `energy-noise.ogg`         | `magic/arcana/energy_noise_01.wav`         | Registry path   |
| `fire-lighting.ogg`        | `world/environment/fire_lighting.wav`      | Registry path   |
| `gut-kick.ogg`             | `combat/attacks/gut_kick_01.wav`           | Registry path   |
| `harpsichord-defeated.ogg` | `outcomes/defeat/harpsichord_defeated.wav` | Registry path   |
| `harpsichord-mystery.ogg`  | `outcomes/events/mystery_event_02.wav`     | Registry path   |
| `ice-in-water.ogg`         | `world/liquids/ice_in_water.wav`           | Registry path   |
| `strong-punch.ogg`         | `combat/attacks/strong_punch_03.wav`       | Registry path   |
| `sword-attack-1.ogg`       | `combat/weapons/sword_attack_01.ogg`       | Registry path   |
| `sword-attack-3.ogg`       | `combat/weapons/sword_attack_03.ogg`       | Registry path   |
| `sword-slice.ogg`          | `combat/weapons/sword_slice.wav`           | Registry path   |
| `toggle-off.ogg`           | `interface/toggles/toggle_off_02.wav`      | Registry path   |

### Trinket library reuse (17)

`Projects/Trinket/Sound Effects/`

| Shipping OGG                    | Tracked raw path within folder                | Source evidence |
| ------------------------------- | --------------------------------------------- | --------------- |
| `fit-control-stun.ogg`          | `combat/status/stun_01.wav`                   | Registry path   |
| `fit-dodge.ogg`                 | `combat/defense/dodge_01.wav`                 | Registry path   |
| `fit-heal.ogg`                  | `magic/support/heal_01.wav`                   | Registry path   |
| `fit-hit-burn-critical.ogg`     | `combat/attacks/hit_burn_critical_01.wav`     | Registry path   |
| `fit-hit-freeze-critical.ogg`   | `combat/attacks/hit_freeze_critical_01.wav`   | Registry path   |
| `fit-hit-holy-critical.ogg`     | `combat/attacks/hit_holy_critical_01.wav`     | Registry path   |
| `fit-hit-holy.ogg`              | `combat/attacks/hit_holy_01.ogg`              | Registry path   |
| `fit-hit-piercing-critical.ogg` | `combat/attacks/hit_piercing_critical_01.wav` | Registry path   |
| `fit-hit-stun-critical.ogg`     | `combat/attacks/hit_stun_critical_01.wav`     | Registry path   |
| `fit-hit-stun.ogg`              | `combat/attacks/hit_stun_01.wav`              | Registry path   |
| `fit-homestead-build.ogg`       | `progression/homestead_build_01.wav`          | Registry path   |
| `fit-item-salvage.ogg`          | `progression/salvage_01.wav`                  | Registry path   |
| `fit-purge.ogg`                 | `magic/support/purge_01.wav`                  | Registry path   |
| `fit-talent-unlock.ogg`         | `progression/talent_unlock_01.wav`            | Registry path   |
| `fit-ui-toggle-off.ogg`         | `interface/toggles/toggle_off.wav`            | Registry path   |
| `fit-ui-toggle-on.ogg`          | `interface/toggles/toggle_on.wav`             | Registry path   |
| `fit-victory.ogg`               | `outcomes/victory/victory_01.wav`             | Registry path   |

### Shared revisions (10)

`Sound Effects/Shared Revisions/`

| Shipping OGG                                                       | Tracked raw path within folder                        | Source evidence              |
| ------------------------------------------------------------------ | ----------------------------------------------------- | ---------------------------- |
| `fit-astral-bow-burn-critical.ogg`                                 | `sound_fit_20261015/astral_bow_burn_critical.wav`     | Registry path                |
| `fit-astral-bow-burn.ogg`                                          | `sound_fit_20261015/astral_bow_burn.wav`              | Registry path                |
| `fit-astral-bow-freeze-critical.ogg`                               | `sound_fit_20261015/astral_bow_freeze_critical.wav`   | Registry path                |
| `fit-astral-bow-freeze.ogg`                                        | `sound_fit_20261015/astral_bow_freeze.wav`            | Registry path                |
| `fit-astral-bow-piercing-critical.ogg`                             | `sound_fit_20261015/astral_bow_piercing_critical.wav` | Registry path                |
| `fit-astral-bow-piercing.ogg`                                      | `sound_fit_20261015/astral_bow_piercing.wav`          | Registry path                |
| `fit-attack-slash-critical.ogg`                                    | `sound_fit_20261015/slash_critical.wav`               | Registry path                |
| `fit-attack-stab-critical.ogg`                                     | `sound_fit_20261015/stab_critical.wav`                | Registry path                |
| `fit-hit-critical.ogg`                                             | `sound_fit_20261015/body_hit_critical.wav`            | Registry path                |
| `ground-impact-large-falling-rocks-various-04-2f578e6a-0-5305.ogg` | `sound_fit_20261015/rock_impact_short.wav`            | Historical archive reference |

### Shared library (10)

`Sound Effects/`

| Shipping OGG             | Tracked raw path within folder         | Source evidence |
| ------------------------ | -------------------------------------- | --------------- |
| `buff-pickup.ogg`        | `magic/support/buff_01.wav`            | Registry path   |
| `card-draw-2.ogg`        | `cards/hand/card_draw_02.wav`          | Registry path   |
| `fireball-1.ogg`         | `magic/elemental/fire/fireball_01.ogg` | Registry path   |
| `fit-control-freeze.ogg` | `magic/elemental/ice/freeze_01.ogg`    | Registry path   |
| `fit-hit-piercing.ogg`   | `combat/attacks/sword_impact_01.ogg`   | Registry path   |
| `horror-sting.ogg`       | `outcomes/defeat/deaths_door.wav`      | Registry path   |
| `ice-throw-1.ogg`        | `magic/elemental/ice/ice_throw_01.ogg` | Registry path   |
| `music-box-mystery.ogg`  | `outcomes/events/mystery_event.wav`    | Registry path   |
| `swish-hit.ogg`          | `combat/attacks/hit_01.wav`            | Registry path   |
| `sword-blocked-1.ogg`    | `combat/defense/block_01.ogg`          | Registry path   |
