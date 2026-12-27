import { assetGroup } from "./asset-group.mjs";
import { SOUND_ENTRY_OWNERS } from "./asset-constants.mjs";
import { validateRegistryEntries } from "./registry-validation.mjs";

/** Raw sound sources transformed or copied into public/sounds. */
export const generatedSoundAssets = [
  ...assetGroup({ folder: "Sounds/Game Sources/Projects/Alchemy/Sound Effects/Workbench", settings: {} }, [
    "workbench-select.ogg",
    "workbench-pick.ogg",
    "workbench-map.ogg",
    "workbench-pause.ogg",
    "workbench-on.ogg",
    "workbench-off.ogg",
    "workbench-denied.ogg",
    "workbench-gear.ogg",
    "workbench-spend.ogg",
    "workbench-remove.ogg",
    "workbench-refresh.ogg",
    "workbench-mix.ogg",
    "workbench-brew.ogg",
    "workbench-draw.ogg",
    "workbench-turn.ogg",
    "workbench-impact.ogg",
    "workbench-body.ogg",
    "workbench-parry.ogg",
    "workbench-armor.ogg",
    "workbench-stun.ogg",
    "workbench-shatter.ogg",
    "workbench-frostfire.ogg",
    "workbench-rupture.ogg",
    "workbench-toxic.ogg",
    "workbench-consecration.ogg",
    "workbench-venom.ogg",
    "workbench-ember.ogg",
    "workbench-poison.ogg",
    "workbench-bleed.ogg",
    "workbench-cleanse.ogg",
    "workbench-purge.ogg",
    "workbench-mana.ogg",
    "workbench-thorns.ogg",
    "workbench-fire-arrow.ogg",
    "workbench-ice-shot.ogg",
    "workbench-storm-arrow.ogg",
    "workbench-venom-arrow.ogg",
    "workbench-blight.ogg",
    "workbench-vines.ogg",
    "workbench-ward.ogg",
    "workbench-quake.ogg",
    "workbench-meteor.ogg",
    "workbench-shield.ogg",
    "workbench-bear.ogg",
    "workbench-phoenix.ogg",
    "workbench-hound.ogg",
    "workbench-whelp.ogg",
    "workbench-scarab.ogg",
    "workbench-ritual.ogg",
  ]),
  ...assetGroup({ folder: "Sounds/Game Sources", settings: {}, targetExtension: ".ogg" }, [
    ["Projects/Trinket/Sound Effects/combat/attacks/hit_stun_01.wav", "fit-hit-stun.ogg"],
    ["Projects/Trinket/Sound Effects/combat/attacks/hit_holy_01.ogg", "fit-hit-holy.ogg"],
    ["Sound Effects/combat/attacks/sword_impact_01.ogg", "fit-hit-piercing.ogg"],
    ["Projects/Trinket/Sound Effects/magic/support/heal_01.wav", "fit-heal.ogg"],
    ["Sound Effects/magic/elemental/ice/freeze_01.ogg", "fit-control-freeze.ogg"],
    ["Projects/Trinket/Sound Effects/combat/defense/dodge_01.wav", "fit-dodge.ogg"],
    ["Projects/Trinket/Sound Effects/progression/salvage_01.wav", "fit-item-salvage.ogg"],
    ["Projects/Trinket/Sound Effects/progression/talent_unlock_01.wav", "fit-talent-unlock.ogg"],
    ["Projects/Trinket/Sound Effects/outcomes/victory/victory_01.wav", "fit-victory.ogg"],
    ["Projects/Trinket/Sound Effects/progression/homestead_build_01.wav", "fit-homestead-build.ogg"],
    ["Sound Effects/Shared Revisions/sound_fit_20261015/body_hit_critical.wav", "fit-hit-critical.ogg"],
    ["Projects/Trinket/Sound Effects/combat/attacks/hit_burn_critical_01.wav", "fit-hit-burn-critical.ogg"],
    ["Projects/Trinket/Sound Effects/combat/attacks/hit_freeze_critical_01.wav", "fit-hit-freeze-critical.ogg"],
    ["Projects/Trinket/Sound Effects/combat/attacks/hit_stun_critical_01.wav", "fit-hit-stun-critical.ogg"],
    ["Projects/Trinket/Sound Effects/combat/attacks/hit_piercing_critical_01.wav", "fit-hit-piercing-critical.ogg"],
    ["Projects/Trinket/Sound Effects/combat/attacks/hit_holy_critical_01.wav", "fit-hit-holy-critical.ogg"],
    ["Sound Effects/Shared Revisions/sound_fit_20261015/slash_critical.wav", "fit-attack-slash-critical.ogg"],
    ["Sound Effects/Shared Revisions/sound_fit_20261015/stab_critical.wav", "fit-attack-stab-critical.ogg"],
    ["Sound Effects/Shared Revisions/sound_fit_20261015/astral_bow_burn.wav", "fit-astral-bow-burn.ogg"],
    ["Sound Effects/Shared Revisions/sound_fit_20261015/astral_bow_freeze.wav", "fit-astral-bow-freeze.ogg"],
    ["Sound Effects/Shared Revisions/sound_fit_20261015/astral_bow_piercing.wav", "fit-astral-bow-piercing.ogg"],
    [
      "Sound Effects/Shared Revisions/sound_fit_20261015/astral_bow_burn_critical.wav",
      "fit-astral-bow-burn-critical.ogg",
    ],
    [
      "Sound Effects/Shared Revisions/sound_fit_20261015/astral_bow_freeze_critical.wav",
      "fit-astral-bow-freeze-critical.ogg",
    ],
    [
      "Sound Effects/Shared Revisions/sound_fit_20261015/astral_bow_piercing_critical.wav",
      "fit-astral-bow-piercing-critical.ogg",
    ],
  ]),
  ...assetGroup(
    { folder: "Sounds/Game Sources/Projects/Alchemy/Sound Effects/approved", settings: {}, targetExtension: ".ogg" },
    ["crystal-bulwark-soft-cast-4ab78de8-0-1600.wav", "plate-mail-gear-movement-fcea0d3b.wav"],
  ),
  ...assetGroup({ folder: "Sounds/Game Sources", settings: {}, targetExtension: ".ogg" }, [
    ["Projects/Alchemy/Sound Effects/combat/weapons/sword_attack_01.ogg", "sword-attack-1.ogg"],
    ["Projects/Alchemy/Sound Effects/combat/weapons/sword_attack_03.ogg", "sword-attack-3.ogg"],
    ["Sound Effects/combat/defense/block_01.ogg", "sword-blocked-1.ogg"],
    ["Projects/Alchemy/Sound Effects/outcomes/events/mystery_event_02.wav", "harpsichord-mystery.ogg"],
    ["Sound Effects/magic/elemental/fire/fireball_01.ogg", "fireball-1.ogg"],
    ["Sound Effects/magic/elemental/ice/ice_throw_01.ogg", "ice-throw-1.ogg"],
    ["Projects/Alchemy/Sound Effects/combat/weapons/sword_slice.wav", "sword-slice.ogg"],
    ["Projects/Alchemy/Sound Effects/cards/hand/card_fan.wav", "card-fan.ogg"],
    ["Projects/Alchemy/Sound Effects/world/environment/fire_lighting.wav", "fire-lighting.ogg"],
    ["Projects/Alchemy/Sound Effects/outcomes/defeat/harpsichord_defeated.wav", "harpsichord-defeated.ogg"],
    ["Sound Effects/outcomes/defeat/deaths_door.wav", "horror-sting.ogg"],
    ["Sound Effects/outcomes/events/mystery_event.wav", "music-box-mystery.ogg"],
    ["Projects/Alchemy/Sound Effects/world/liquids/ice_in_water.wav", "ice-in-water.ogg"],
    ["Projects/Alchemy/Sound Effects/magic/support/buff_pickup_04.wav", "buff-pickup-1.ogg"],
    ["Sound Effects/combat/attacks/hit_01.wav", "swish-hit.ogg"],
    ["Projects/Alchemy/Sound Effects/combat/attacks/strong_punch_03.wav", "strong-punch.ogg"],
  ]),
  ...assetGroup(
    { folder: "Sounds/Game Sources/Projects/Alchemy/Sound Effects/approved", settings: {}, targetExtension: ".ogg" },
    [
      "harpsichord-chime-positive-f88163a6-0-1144.wav",
      "harpsichord-negative-quick-fd60821c-0-1146.wav",
      "fireball-02-e587c4fa-0-3000.wav",
      "monster-bite-3-7193d1d8-0-1339.wav",
      "ilmarinen-blacksmith-forge-hammer-anvil-strik-0f11505a-0-432.wav",
      "texture-whoosh-02-fast-02-1c520254-0-835.wav",
      "grand-piano-chime-positive-e36bc9a2-0-979.wav",
      "music-box-level-complete-062b379c-0-4197.wav",
      "burning-house-t4-fire-low-intensity-with-crac-69b70331-0-12000.wav",
      "atmo-eerie-cave-water-drips-emptyness-howling-f2038732-0-12000.wav",
      "dice-roll-01-b4d30a6d-0-430.wav",
      "lightning-impact-ac84ed8a-0-2000.wav",
      "bow-attack-01-626d2d6d-0-3000.wav",
      "bow-attack-02-d2ecb917-0-3000.wav",
      "bread-curst-bite-mouth-close-chew-crunch-vari-fefd384f-0-1440.wav",
      "dark-spell-life-tap-03-dd1d0dd1-0-2754.wav",
      "efx-int-mutt-growl-42-b-ef1caab1-0-2443.wav",
      "battle-focus-church-choir-dm-a47d5cbc-0-2500.wav",
      "battle-focus-purge-01-ef2ba588-0-1500.wav",
      "battle-focus-arcane-metal-01-5abcc0c6-250-1500.wav",
      "battle-focus-church-choir-dm-a47d5cbc-0-1500.wav",
      "battle-focus-illusion-mystery-magical-water-44c5b75b-0-1500.wav",
      "battle-focus-magspel-cast-casting-buff-hy-pc-6b612bab-50-1500.wav",
      "battle-focus-magic-generic-haunted-old-grimoire-open-f8eb7607-280-1500.wav",
    ],
  ),
  ...assetGroup(
    { folder: "Sounds/Game Sources/Projects/Alchemy/Sound Effects/curated", settings: {}, targetExtension: ".ogg" },
    ["coins-gather-quick.ogg", "swipe.ogg", "whoosh-1.ogg"],
  ),
];

/** Committed sounds without raw sources that remain owned by the sound pipeline. */
export const curatedSoundFiles = [];

/** Validate sound ownership before the optimizer writes outputs. */
export async function validateSoundAssetRegistry({ sourceDir } = {}) {
  const errors = [];
  const targetPattern = /^[^/\\]+\.ogg$/u;
  try {
    await validateRegistryEntries(generatedSoundAssets, {
      sourceDir,
      sourcePattern: /\.(ogg|wav|mp3)$/iu,
      targetPattern,
      caseInsensitiveDuplicates: true,
      label: "Sound asset registry",
      reservedTargets: curatedSoundFiles,
      reservedMessage: (target) => `Sound target is both generated and curated: "${target}".`,
    });
    await validateRegistryEntries(
      curatedSoundFiles.map((target) => ({ target })),
      {
        targetPattern,
        allowMissingSource: true,
        caseInsensitiveDuplicates: true,
        label: "Curated sound registry",
      },
    );
  } catch (error) {
    const details = error instanceof Error ? error.cause?.details : undefined;
    if (Array.isArray(details)) {
      for (const detail of details) errors.push(String(detail));
    } else {
      errors.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (errors.length > 0) throw new Error(`Sound asset registry validation failed:\n- ${errors.join("\n- ")}`);
}

/** Owner tag for a prepared OGG: generated transforms vs curated commits. MP3 fallbacks mirror their OGG source owner. */
export function soundEntryOwner(target, generatedTargets = new Set(generatedSoundAssets.map(({ target }) => target))) {
  return generatedTargets.has(target) ? SOUND_ENTRY_OWNERS.generated : SOUND_ENTRY_OWNERS.curated;
}

/** MP3 fallback sibling for a prepared OGG. */
export function mp3FallbackName(ogg) {
  return ogg.replace(/\.ogg$/i, ".mp3");
}
