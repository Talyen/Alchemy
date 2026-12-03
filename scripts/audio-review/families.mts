import { parseLibraryFilename, type ReviewCandidate, type ReviewManifest } from "./core.mjs";

type Excerpt = Omit<ReviewCandidate, "path" | "assetId">;

// Library filenames carry their stable asset IDs. Declaration order is audition order.
function clips(recordings: Record<string, Excerpt>): ReviewCandidate[] {
  return Object.entries(recordings).map(([path, preview]) => ({
    path,
    assetId: parseLibraryFilename(path).assetId,
    ...preview,
  }));
}

function excerpt(start: number, duration: number, note: string): Excerpt {
  return { start, duration, note };
}

function recording(duration: number) {
  return excerpt(0, duration, "Full recording at original level or matched level.");
}

function opening(duration: number) {
  return excerpt(
    0,
    duration,
    `First ${duration} seconds of a longer recording; choose the final take after listening.`,
  );
}

function audition(start: number, duration: number) {
  return excerpt(
    start,
    duration,
    "First prominent event selected from signal levels, with 5 ms edge fades. Unheard; compare both candidates before choosing.",
  );
}

export const families: ReviewManifest["families"] = [
  {
    id: "bleed-tick-soft-impact",
    title: "Bleed tick soft impact",
    rationale: "The selected compact soft impact distinguishes ongoing Bleed from a new monster bite.",
    candidates: clips({
      "combat/gore_wood_beating_flesh_wet_blood_splat_soft_4__timothy_mchugh_gorification_hd__299cd3093d7e9492.flac":
        excerpt(0, 0.85, "Approved G excerpt; the production source includes 12 ms edge fades and the audition gain."),
    }),
  },
  {
    id: "paper",
    title: "Card handling",
    rationale:
      "Paper on felt gives card movement a physical identity. Prefer a small dealt-card take over a large shuffle; keep frequent draws quiet.",
    candidates: clips({
      "cards/games_deck_of_cards_dealt_on_to_felt_table_surface_43__timothy_mchugh_playing_cards_betting_chips__7c8f32b690ad942b.flac":
        recording(0.862437),
      "cards/card_draw_01__existing_library_unattributed__081285164b6b602a.flac": recording(0.348299),
      "cards/gathering_a_pile_of_small_cards_05__sound_ex_machina_paper_cardboard__ccbc2e11f85c650f.flac": opening(2),
    }),
  },
  {
    id: "shuffle",
    title: "Discard, removal and packs",
    rationale:
      "A brief fan or paper gather distinguishes a batch from a single draw. Removal should feel final without implying damage.",
    candidates: clips({
      "cards/gathering_a_pile_of_small_cards_05__sound_ex_machina_paper_cardboard__ccbc2e11f85c650f.flac": opening(3),
      "cards/card_fan__existing_library_unattributed__1890b6b187126f5f.flac": recording(0.394739),
      "cards/games_deck_of_cards_handled_shuffled_and_tapped_onto_table_1__timothy_mchugh_playing_cards_betting_chips__a095ddcf88b70773.wav":
        recording(2.741333),
    }),
  },
  {
    id: "page",
    title: "Collection and book pages",
    rationale:
      "A real page turn supports the Collection and Library Owl without adding a musical reward to routine browsing.",
    candidates: clips({
      "items/turn_page_thick_magazine_002__3maze_books_magazines__c24a548abb96aa5b.flac": recording(0.927083),
      "items/catalogue_page_turn_9__touchdown_audio_the_white_stuff__8ee66c00b72cba10.wav": recording(0.818052),
      "items/page_turn__existing_library_unattributed__c8ceca6bfe4fb524.flac": recording(0.905578),
    }),
  },
  {
    id: "click",
    title: "Navigation and selection",
    rationale:
      "Short mechanical button takes are plausible tactile UI candidates. Keep them soft, with no celebratory meaning on ordinary selection.",
    candidates: clips({
      "interface/button_assorted_03__existing_library_unattributed__fc496fdd09d81c3a.flac": recording(0.358917),
      "interface/button_assorted_02__existing_library_unattributed__fe2e19abd593c050.flac": recording(0.4365),
      "interface/analog_synthesized_ui_button_click_tone_1__the_chris_alan_analog_synthesized_ui_sfx__d766acdfcd333bea.flac":
        recording(0.095312),
    }),
  },
  {
    id: "toggle-on",
    title: "Enable setting",
    rationale:
      "Retain the short toggle if it fits after audition. A switch is stronger than a generic selection click.",
    candidates: clips({
      "interface/toggle_on_02__existing_library_unattributed__d2e16090e00cd6c0.flac": recording(0.476009),
      "interface/button_assorted_03__existing_library_unattributed__fc496fdd09d81c3a.flac": recording(0.358917),
    }),
  },
  {
    id: "toggle-off",
    title: "Disable setting",
    rationale:
      "Keep on/off distinct while using one tactile family. This source is also the existing End Turn registration.",
    candidates: clips({
      "interface/toggle_off_02__existing_library_unattributed__3fda95562a48031f.flac": recording(0.429569),
      "interface/toggle_off__existing_library_unattributed__297909c316af4680.flac": recording(0.639729),
    }),
  },
  {
    id: "error",
    title: "Rejected action",
    rationale:
      "A short harpsichord negative offers fantasy character with less alarm than a modern denied beep. Reserve it for an attempted action, not disabled hover.",
    candidates: clips({
      "music_and_outcomes/harpsichord_negative_quick__existing_library_unattributed__fd60821c6e944f8f.flac":
        recording(1.145533),
      "interface/denied__existing_library_unattributed__b82cdf1e4f349e68.flac": recording(1.333333),
    }),
  },
  {
    id: "transition",
    title: "Screen movement and dodge",
    rationale: "A fast texture whoosh can acknowledge a major transition or dodge. Avoid repeating it on every hover.",
    candidates: clips({
      "combat/texture_whoosh_02_fast_02__soundrangers_whooshes_and_transitions__1c520254f5674b51.flac":
        recording(0.834531),
      "combat/hkap2_spin_whoosh_2a__noizboy_hong_kong_action_kit_hit_kit_2__261f31e98c726fc2.wav": recording(0.60826),
    }),
  },
  {
    id: "equip",
    title: "Equipping gear",
    rationale:
      "Cloth/equipment movement better suggests handling gear than a metal UI button alone; retain a metal accent for armored slots.",
    candidates: clips({
      "interface/equip_01__existing_library_unattributed__786d2b95b31cfbc6.flac": recording(1.571771),
      "interface/metal_button_04__existing_library_unattributed__fe01c6d3b9480bfa.flac": recording(0.499521),
      "movement/foley_soldier_gear_equipment_metal_cloth_heavy_movement_light_08__gamemaster_audio_footstep_and_foley_sounds__fcea0d3bb242ab3e.flac":
        excerpt(0, 1.0775520833333334, "Full recording; approved for Plate Mail."),
      "movement/leatherarmor_rustle_03__double_trouble_audio_medieval_armor_and_im__ba8ddcf091d7fdc3.flac": excerpt(
        0,
        0.93,
        "Approved equipment rustle excerpt for Armor gained.",
      ),
    }),
  },
  {
    id: "blade",
    title: "Blade attacks",
    rationale:
      "A designed melee sword take suggests an attack rather than a generic body hit. Compare existing sword attacks before choosing a heavier replacement.",
    candidates: clips({
      "combat/melee_sword_attack_04__sound_spark_llc_gore__77e022f2123c6797.flac": recording(1.372344),
      "combat/sword_attack_01__existing_library_unattributed__30f752c8bbaac9ee.ogg": recording(3),
      "combat/sword_attack_02__existing_library_unattributed__1e6f03e1cd618b7d.ogg": recording(3),
    }),
  },
  {
    id: "impact",
    title: "Physical hit",
    rationale:
      "A short deep body hit avoids making every hit sound like a sword. Keep the impact distinct from the attack windup.",
    candidates: clips({
      "combat/hand_to_hand_combat_body_hits_deep_punch_02__the_chris_alan_hand_to_hand_combat_body_hi__2265fdc25df1d5fe.flac":
        recording(0.207583),
      "combat/punch_03__existing_library_unattributed__3988123cf8cc1cbb.wav": recording(0.482083),
    }),
  },
  {
    id: "heavy",
    title: "Heavy attacks and Stun",
    rationale:
      "A heavier gore/body punch is a candidate for Bash and brute hits; listen for excess gore and a tail that could mask the next action.",
    candidates: clips({
      "combat/efx_sd_gore_punch_02_b_m__coll_anderson_gore__cf6585bd00ef3da4.flac": recording(3.093333),
      "combat/gut_kick_01__existing_library_unattributed__760c2dcd9278e544.flac": recording(2.5),
    }),
  },
  {
    id: "parry",
    title: "Block and metal defense",
    rationale:
      "Medieval armor parry is a direct material match for Block. Avoid using the same strength for gaining Block and absorbing a hit.",
    candidates: clips({
      "combat/weapon_impact_parry_01__double_trouble_audio_medieval_armor_and_im__1b12234aca325a25.flac":
        recording(0.921833),
      "combat/heavy_armor_block_01__existing_library_unattributed__a169e2a5350c7868.mp3": recording(2),
      "combat/sword_clash__existing_library_unattributed__df513702f53e0117.flac": recording(0.348299),
    }),
  },
  {
    id: "critical",
    title: "Critical hit and Shatter",
    rationale:
      "A short clash distinguishes a critical impact. A brittle ice alternative belongs to Shatter rather than every critical hit.",
    candidates: clips({
      "combat/sword_clash_02__existing_library_unattributed__57d075a4aa3f50d2.flac": recording(0.267029),
      "combat/ice_impact_debris_heavy_single_fienup_015_sis2__soundopolis_icy_snow_2_hd__3d39507f328cb6cc.flac":
        recording(1.413333),
    }),
  },
  {
    id: "bow",
    title: "Archery",
    rationale:
      "Bow release supplies the missing shared identity for Archery. Elemental arrow cards can later layer a quiet elemental accent.",
    candidates: clips({
      "combat/bow_attack_01__existing_library_unattributed__626d2d6da17c1173.ogg": recording(3),
      "combat/bow_attack_02__existing_library_unattributed__d2ecb917432cd15e.ogg": recording(3),
      "combat/future_weapons_3_crossbow_arrow_hit_2__soundmorph_future_weapons_3__5d67b59c924fb233.flac":
        recording(1.624073),
    }),
  },
  {
    id: "fire",
    title: "Burn and fire spells",
    rationale:
      "Compare another fireball take against the current one. Keep tick accents smaller than spell casts; avoid another hit layer when the impact already communicates damage.",
    candidates: clips({
      "magic/fireball_02__existing_library_unattributed__e587c4fab796fcfc.ogg": recording(3),
      "magic/fireball_01__existing_library_unattributed__7b515ce1c85396b7.ogg": recording(3),
      "combat/torch_impact_01__existing_library_unattributed__aa35e887876a1ca9.ogg": recording(3),
    }),
  },
  {
    id: "ice",
    title: "Freeze and ice spells",
    rationale:
      "Designed ice debris gives a brittle material identity; compare against the existing ice throw. Buff-positive ice is useful for wards.",
    candidates: clips({
      "magic/magic_ice_whoosh_ice_bloc_debris_01__articulated_sounds_magic_elements_vol_1__2eb4176c9b7cd7e4.flac":
        recording(2.352219),
      "world/ice_throw_01__existing_library_unattributed__cd5b436a0c0c7866.ogg": recording(4),
      "magic/ice_spell_ice_spell_buff_positive_02__sound_spark_llc_magic_spells_buffs_and_att__67cfc88cca9fc827.flac":
        recording(1.8835),
      "magic/ice_cast_spell_soft_02__existing_library_unattributed__4ab78de83ad443fc.flac": excerpt(
        0,
        1.6,
        "Approved soft casting excerpt for Crystal Bulwark.",
      ),
    }),
  },
  {
    id: "lightning",
    title: "Lightning and Nature electricity",
    rationale:
      "A short electric surge separates lightning from fire and general arcane hum. Check brightness and fatigue on repeated arrows.",
    candidates: clips({
      "magic/electric_surge_blast_04__gamemaster_audio_magic_and_spell_sounds__c8cb6d5c07cad872.flac":
        recording(1.91926),
      "magic/lightning_cast_s__existing_library_unattributed__66735590b9f1cb24.flac": recording(1.625),
      "magic/lightning_impact__existing_library_unattributed__ac84ed8a167b00dc.flac": recording(2),
    }),
  },
  {
    id: "earth",
    title: "Stone, Meteor and Earthquake",
    rationale:
      "Falling rocks can give stone enemies and Earthquake appropriate mass. Meteor may keep its current designed swarm if the rock recording lacks magic.",
    candidates: clips({
      "combat/ground_impact_large_falling_rocks_various_04__articulated_sounds_magic_elements_vol_1__2f578e6a54f50842.flac":
        recording(5.304979),
      "crafting/rock_meteor_swarm_01__existing_library_unattributed__03a28dd627c824a9.ogg": recording(6),
    }),
  },
  {
    id: "nature",
    title: "Vines, Thorns and natural magic",
    rationale:
      "A designed air/foliage swirl suggests living movement. Use sparingly; do not add a cue to every passive Thorns calculation.",
    candidates: clips({
      "magic/magic_air_large_whoosh_swirl_wind_gust_foliage_01__articulated_sounds_magic_elements_vol_1__b043bd250f274868.flac":
        recording(2.285677),
      "crafting/wood_breaking_cracking_snapping_breaking_peeling_bones_break_snap_crack_13__matt_script_you_me_debris__d8b1cf2e907a0653.flac":
        recording(1.332688),
    }),
  },
  {
    id: "poison",
    title: "Poison, acid and slime",
    rationale:
      "A jelly/liquid impact fits organic poison or slime better than metallic damage. Small bubbles offer a quieter status alternative.",
    candidates: clips({
      "combat/jelly_movement_gore_liquid_splat_impact_slime_various09__mattia_cellotto_the_borax_experiment__39ef492375854f47.flac":
        recording(0.613333),
      "world/bubbles_04__existing_library_unattributed__942dba3f2d4b0b49.wav": recording(1.010438),
      "world/unfathomed_hydrophone_submerged_largeplastic_water_foam_gurgling_gentle__eiravaein_works_unfathomed__107f944c9f98c1d0.flac":
        recording(2.941625),
    }),
  },
  {
    id: "bleed",
    title: "Bleed and bites",
    rationale:
      "A compact bite or dry tissue/bone accent fits tearing attacks. Tick sounds remain optional because another wet layer can become tiring.",
    candidates: clips({
      "creatures/monster_bite_3__olivier_girardot_monsters__7193d1d8f9e4d76e.flac": recording(1.338937),
      "combat/gore_bone_break_and_flesh_tear_dry_soft_5__timothy_mchugh_gorification_hd__a654292a027c33d1.flac":
        recording(1.36),
      "combat/gore_bone_break_wet_juicy_hard_2__timothy_mchugh_gorification_hd__77190fefce8bb2b5.flac":
        recording(1.093333),
    }),
  },
  {
    id: "heal",
    title: "Health restoration and Cleanse",
    rationale:
      "A dedicated heal texture separates restoration from ordinary pickup. The short musical alternative is easier to read among combat impacts.",
    candidates: clips({
      "magic/heal_01__existing_library_unattributed__2847537ec06e3c64.flac": recording(2.878),
      "music_and_outcomes/grand_piano_chime_quick__existing_library_unattributed__f2f1e39641e35e93.flac":
        recording(1.078594),
      "magic/buff_pickup_04__existing_library_unattributed__14da4a0663bd9f7f.flac": recording(2.5),
    }),
  },
  {
    id: "holy",
    title: "Holy and major blessings",
    rationale:
      "A gentle tuned chime can establish Holy without borrowing fireball. Listen for overly ambient tails before using it on frequent attacks.",
    candidates: clips({
      "items/helina_windchimes_mixed_paper_aluminum_tuned_glassclappermini_windcatcher_cottonrope_relea__eiravaein_works_helina__ca9649eafb7a150b.flac":
        opening(4),
      "music_and_outcomes/harpsichord_chime_positive__existing_library_unattributed__f88163a637a68068.flac":
        recording(1.144467),
    }),
  },
  {
    id: "mana",
    title: "Mana and arcane support",
    rationale:
      "A compact casting/buff take distinguishes Mana from food pickups. Avoid a continuous hum for one-off resource changes.",
    candidates: clips({
      "magic/magspel_cast_casting_buff_hy_pc_003__existing_library_unattributed__869c4a8362c702cb.flac": recording(2.5),
      "magic/energy_noise_01__existing_library_unattributed__6c03709f5f91634e.flac": recording(2.619323),
      "magic/magangl_buff_buff_pickup_hy_pc_005__existing_library_unattributed__919a596c9543d7b8.flac": recording(2.5),
    }),
  },
  {
    id: "dark",
    title: "Dark pacts and blood magic",
    rationale:
      "Life Tap directly matches sacrificial magic. Its darkness should communicate a pact rather than a generic success reward.",
    candidates: clips({
      "magic/dark_spell_life_tap_03__sound_spark_llc_magic_spells_buffs_and_att__dd1d0dd1c90ef7ee.flac":
        recording(2.754104),
      "magic/magspel_cast_casting_buff_hy_pc_004__existing_library_unattributed__fded9548efba5ccf.flac": audition(
        0.02,
        1.5,
      ),
    }),
  },
  {
    id: "wish",
    title: "Wish, Mystery and Corruption",
    rationale:
      "Available short casting takes replace the missing Doppler and Weirdness sources; audition for arcane identity.",
    candidates: clips({
      "magic/magspel_cast_casting_buff_hy_pc_004__existing_library_unattributed__fded9548efba5ccf.flac": audition(
        0.02,
        1.5,
      ),
      "magic/magspel_cast_casting_buff_hy_pc_001__existing_library_unattributed__6b612bab4fa9e078.flac": audition(
        0.05,
        1.5,
      ),
    }),
  },
  {
    id: "potion",
    title: "Potion use and bottles",
    rationale:
      "Glass pour and fizz suggests an actual Potion. The bottle-open alternative is shorter; the existing ice-in-water source is a useful baseline.",
    candidates: clips({
      "items/burst_glass_release_bottle_pour_fizz_cistern_empty_marble_slosh__eiravaein_sound_burst__1b85561d4b87d2de.flac":
        opening(3),
      "items/ramunebottle_open_marble_punch_decompress_ping_glass__eiravaein_works_vaeyan_i__6548c33612f8f6bc.flac":
        recording(0.368),
      "world/ice_in_water__existing_library_unattributed__d4fc2b8de4e05d38.flac": recording(0.487619),
    }),
  },
  {
    id: "brew",
    title: "Potion mixing, strengthening and brewing",
    rationale:
      "Submerged glass fizz and gurgle is a strong material match for alchemy. These long recordings need a listening-selected final excerpt.",
    candidates: clips({
      "world/unfathomed_hydrophone_submerged_smallglass_effervescenttabs_carbonateddrink_pouring_fillin__eiravaein_works_unfathomed__9ef141584b991342.flac":
        opening(4),
      "world/liquids_gingerbeer_pour_plop_gurgling_fizzy_effervescent_close_m__eiravaein_works_vaeyan_ii__79e9e572b8d56905.flac":
        opening(4),
      "world/bubbles_03__existing_library_unattributed__1c11a8245d9143ec.wav": recording(1.424792),
    }),
  },
  {
    id: "food",
    title: "Rations and berries",
    rationale:
      "A small bread bite can replace the generic buff pickup for food. Check mouth noise before reusing it for every ration.",
    candidates: clips({
      "world/bread_curst_bite_mouth_close_chew_crunch_various21__mattia_cellotto_crunch_mode__fefd384f414f2505.flac":
        recording(1.44),
      "magic/buff_pickup_01__existing_library_unattributed__dab5917f211ec980.flac": opening(2),
    }),
  },
  {
    id: "coins",
    title: "Gold gain, spending and purchases",
    rationale:
      "Coins in a sack or dropped on a soft surface feel tangible and stay short. Gain and spending may share a family but should not trigger twice per transaction.",
    candidates: clips({
      "items/coins_in_sack_held_by_drawstring_06__shapeforms_the_mint_coins_and_money__30fa746b5854e61e.flac":
        recording(0.47),
      "items/coins_drop_carpet_06__shapeforms_the_mint_coins_and_money__396f065a95ab129d.flac": recording(0.65),
      "movement/coins_pouch_leather_drop_into_takes_3__effectsworks_coinage__bbe032a583692ea4.flac": opening(2),
    }),
  },
  {
    id: "dice",
    title: "Luck and gambling",
    rationale:
      "A real dice roll directly acknowledges Roll the Dice and gambling effects. Avoid using chance-result audio before the result is committed.",
    candidates: clips({
      "cards/dice_roll_01__existing_library_unattributed__b4d30a6d0efe6992.flac": recording(0.429569),
      "cards/dice_roll_04__existing_library_unattributed__8c99d07d759fa285.flac": recording(0.62839),
    }),
  },
  {
    id: "forge",
    title: "Forge, crafting and Forge Golem",
    rationale:
      "A short blacksmith anvil strike is a precise material match for forging and metallic boss weight; reject excessive ringout after audition.",
    candidates: clips({
      "crafting/ilmarinen_blacksmith_forge_hammer_anvil_strike_loose_ringing_splash_iron_thin_m__eiravaein_works_ilmarinen__0f11505ac361bf7b.flac":
        recording(0.432),
      "crafting/ilmarinen_blacksmith_forge_hotiron_water_squelch_sizzle_rough_popping_m__eiravaein_works_ilmarinen__16b445e000b28396.flac":
        recording(2.304),
    }),
  },
  {
    id: "salvage",
    title: "Salvaging and broken materials",
    rationale:
      "A compact wood/debris crack suggests dismantling rather than mining. The existing mining cue remains a comparison candidate.",
    candidates: clips({
      "crafting/wood_breaking_cracking_snapping_breaking_peeling_bones_break_snap_crack_13__matt_script_you_me_debris__d8b1cf2e907a0653.flac":
        recording(1.332688),
      "crafting/mine_02__existing_library_unattributed__efb291c33b901722.ogg": recording(2),
    }),
  },
  {
    id: "bone",
    title: "Skeleton and bone movement",
    rationale:
      "A dry bone crack gives Risen Skeleton a distinct material identity. Keep it quiet on the repeated companion effect.",
    candidates: clips({
      "combat/bone_cracking_18__membrans_bone_crackings_sound_pack_01__cbf22510e53ef270.flac": recording(0.480677),
      "combat/bone_cracking_34__membrans_bone_crackings_sound_pack_01__915bcf97ef26ed1a.flac": recording(0.794813),
    }),
  },
  {
    id: "beast",
    title: "Creature attacks and summons",
    rationale:
      "A short creature attack is an alternative to sword hits for beasts. These are designed creature takes, not verified species recordings.",
    candidates: clips({
      "creatures/creature_monster_attack_09__matiasmacsd_creatures_zone__108cd42b5b26ea82.flac": recording(1.854313),
      "creatures/monster_within_hunter_fley_attack02__soundmorph_monster_within__67e151f278a87638.flac":
        recording(1.482531),
      "creatures/monster_bite_3__olivier_girardot_monsters__7193d1d8f9e4d76e.flac": recording(1.338937),
    }),
  },
  {
    id: "canine",
    title: "Wolf and Retriever summons",
    rationale:
      "A close dog bark/growl can mark a canine summon. Prefer an effect-based cue for repeated combat turns; no authentic wolf take is established.",
    candidates: clips({
      "creatures/dog_big_close_barking_3_011__bart_kamski_dogs_game_ready__568b3d3f31f36500.flac": recording(1.395828),
      "creatures/efx_int_mutt_growl_42_b__coll_anderson_dog__ef1caab144992a7a.flac": recording(2.442667),
    }),
  },
  {
    id: "wood",
    title: "Blight Treant and wooden impacts",
    rationale:
      "A dry snapping wood take gives the Treant a distinct identity rather than the shared heavy punch. Ability turns still use their card sound.",
    candidates: clips({
      "crafting/wood_breaking_cracking_snapping_breaking_peeling_bones_break_snap_crack_13__matt_script_you_me_debris__d8b1cf2e907a0653.flac":
        recording(1.332688),
      "crafting/wood_break__existing_library_unattributed__806bb3cf7d939192.flac": recording(0.623188),
    }),
  },
  {
    id: "progress",
    title: "Talents, Homestead and discoveries",
    rationale:
      "A short harpsichord positive fits fantasy progression. Retain the music-box alternative if its brighter tone better matches the game.",
    candidates: clips({
      "music_and_outcomes/harpsichord_chime_positive__existing_library_unattributed__f88163a637a68068.flac":
        recording(1.144467),
      "music_and_outcomes/music_box_chime_positive__existing_library_unattributed__cceca0183473c3f1.flac":
        recording(1.645918),
      "music_and_outcomes/grand_piano_chime_positive__existing_library_unattributed__e36bc9a2ca2c0432.flac":
        recording(0.978617),
    }),
  },
  {
    id: "victory",
    title: "Victory and run completion",
    rationale:
      "Keep the existing harpsichord completion as the leading candidate; compare music-box and piano alternatives instead of replacing for novelty.",
    candidates: clips({
      "music_and_outcomes/harpsichord_level_complete__existing_library_unattributed__b75cb0b674e56eb7.flac":
        recording(3.697098),
      "music_and_outcomes/music_box_level_complete__existing_library_unattributed__062b379c143839a6.flac":
        recording(4.197234),
      "music_and_outcomes/grand_piano_level_complete__existing_library_unattributed__cf8877332cbec336.flac":
        recording(3.783991),
    }),
  },
  {
    id: "defeat",
    title: "Defeat",
    rationale:
      "Keep the concise existing harpsichord defeat pending listening. A softer music-box alternative may better suit ordinary failed runs.",
    candidates: clips({
      "music_and_outcomes/harpsichord_defeated__existing_library_unattributed__b707cf3a0eca1b4a.flac":
        recording(2.997732),
      "music_and_outcomes/music_box_defeated__existing_library_unattributed__4479bcff0d112d33.flac":
        recording(3.497732),
      "music_and_outcomes/defeat_01__existing_library_unattributed__ade5f9a32c63f077.flac": recording(3.89034),
    }),
  },
  {
    id: "danger",
    title: "Death’s Door and boss warning",
    rationale:
      "Retain the short Death’s Door sting until a better warning is established. Avoid implying immediate defeat on a boss-route warning.",
    candidates: clips({
      "world/deaths_door__existing_library_unattributed__58a16863d12e2bba.flac": recording(0.879819),
    }),
  },
  {
    id: "death",
    title: "Enemy death",
    rationale:
      "Compare the existing slice against dry bone cracking for non-flesh enemies. Keep death acknowledgment short and below victory.",
    candidates: clips({
      "combat/sword_slice__existing_library_unattributed__a38188b702a7e08c.flac": recording(0.766259),
      "combat/bone_cracking_18__membrans_bone_crackings_sound_pack_01__cbf22510e53ef270.flac": recording(0.480677),
    }),
  },
  {
    id: "rest",
    title: "Campfire rest",
    rationale:
      "A short fire-lighting cue fits the Campfire action; restoration can use its own quiet heal accent if needed.",
    candidates: clips({
      "crafting/fire_lighting__existing_library_unattributed__254ea560ab3602e6.flac": recording(0.650159),
    }),
  },
  {
    id: "amb-fire",
    title: "Optional Campfire / forge ambience",
    rationale:
      "Low fire crackle could support Campfire and the forge. This is a 12-second excerpt, not a validated seamless loop.",
    candidates: clips({
      "crafting/firecracklinginawoodstove__uberduo_the_cabin_audio_playset__94e204a918003f16.flac": opening(12),
      "crafting/burning_house_t4_fire_low_intensity_with_crackling_mkh8060__pole_position_the_burning_house_library__69b703317050a173.wav":
        opening(12),
    }),
  },
  {
    id: "amb-forest",
    title: "Optional exploration / Homestead ambience",
    rationale:
      "Quiet forest birds and wind can support exploration. Check geographic character and competing calls before looping.",
    candidates: clips({
      "creatures/forest_quiet_birds_and_wind_the_morning_140313_00__charlie_atanasyan_philippines_sound_librar__829d240311619c79.flac":
        opening(12),
      "world/flatwoods_pinecastle_nature_forest_whispering_pines_02__sound_spark_llc_forest_ambience_1_central__6e97e0f699807c12.flac":
        excerpt(
          0,
          12,
          "Opening 12-second excerpt. Unusually quiet source (−56.8 dB mean, −41.3 dB peak in this excerpt); the +12 dB preview boost cap leaves it quiet. Treat as a weak alternate and review gain/noise before use.",
        ),
    }),
  },
  {
    id: "amb-cave",
    title: "Optional Labyrinth / Mystery ambience",
    rationale:
      "Cave water and air can support the Labyrinth or Mystery. Keep a low level and avoid masking the music. Loop seams are unverified.",
    candidates: clips({
      "world/ambience_zinc_mine_running_water_distant_cave_underground__robin_barstow_the_zinc_mines__101eb7ae425f4110.flac":
        opening(12),
      "world/atmo_eerie_cave_water_drips_emptyness_howling_interior_wind_oppressive_loop__articulated_sounds_ghosts_return__f2038732033b1b52.flac":
        opening(12),
    }),
  },
  {
    id: "amb-alchemy",
    title: "Optional alchemy ambience",
    rationale:
      "Gentle bubbles could form an alchemy texture; this is not a designed room loop, and repeated transients may distract.",
    candidates: clips({
      "world/unfathomed_hydrophone_submerged_largeplastic_water_foam_gurgling_gentle__eiravaein_works_unfathomed__107f944c9f98c1d0.flac":
        recording(2.941625),
      "world/057500_bubbling_creek_loop__the_sound_pack_tree_sonic_seaside__f8bce678d6aa0954.flac": opening(12),
    }),
  },
  {
    id: "quiet",
    title: "Intentional quiet",
    rationale:
      "Existing visible feedback is sufficient for inspection and continuous adjustment. Reserve sound for committed actions rather than every render or pointer movement.",
    silenceReason:
      "Keep passive inspection, tooltips, continuous sliders, and automatic saves quiet; no sound candidate is needed.",
    candidates: [],
  },
  {
    id: "battle-focus-card-avatar",
    title: "Avatar audition",
    rationale:
      "Two source-specific alternatives for Avatar. These are unapproved listening candidates; no production replacement is installed.",
    candidates: clips({
      "world/church_choir_dm__certified_audio_ambient_soundscapes__a47d5cbcd05115a4.flac": audition(0, 2.5),
      "combat/impact_sound_design_hit_chime_resonant_hit_chime_accent_tinkle_fast__airborne_sound_crisis_accents__f6318a19f7ff55a2.wav":
        audition(0, 2.5),
    }),
  },
  {
    id: "battle-focus-card-exorcism",
    title: "Exorcism audition",
    rationale:
      "Four listening options, including the original pair. Compare their character before choosing; no production replacement is installed.",
    candidates: clips({
      "magic/purge_01__existing_library_unattributed__ef2ba58846d5bd45.flac": audition(0, 1.5),
      "magic/sorcery_ck_effect_reverse_explosion_02__rock_the_speakerbox_sorcery__5fd0b4261693e69f.wav": audition(
        2.83,
        1.5,
      ),
      "magic/casting_charge_matter_grow_04__gamemaster_audio_magic_and_spell_sounds__27c0faf91f7c4909.flac": excerpt(
        0,
        1.167,
        "Additional listening option. Full charge and impact take, with 5 ms edge fades; unheard.",
      ),
      "magic/spell_impact_01__existing_library_unattributed__962097dd78656709.ogg": excerpt(
        0,
        0.371,
        "Additional listening option. First prominent event selected from signal levels, with 5 ms edge fades; unheard.",
      ),
    }),
  },
  {
    id: "battle-focus-card-sanctified-plate",
    title: "Sanctified Plate audition",
    rationale:
      "Two source-specific alternatives for Sanctified Plate. These are unapproved listening candidates; no production replacement is installed.",
    candidates: clips({
      "magic/arcane_metal_01__existing_library_unattributed__5abcc0c609bce213.flac": audition(0.25, 1.5),
      "combat/plate_impact_hard_02__double_trouble_audio_medieval_armor_and_im__a6a1ca66d08efd92.flac": audition(
        0,
        0.764,
      ),
    }),
  },
  {
    id: "battle-focus-card-tithe",
    title: "Tithe audition",
    rationale:
      "Two source-specific alternatives for Tithe. These are unapproved listening candidates; no production replacement is installed.",
    candidates: clips({
      "combat/impact_sound_design_hit_chime_resonant_hit_chime_accent_tinkle_fast__airborne_sound_crisis_accents__f6318a19f7ff55a2.wav":
        audition(0, 1.5),
      "music_and_outcomes/harpsichord_chime_quick__existing_library_unattributed__d4797e91fa2b61fd.flac": audition(
        0,
        1.07,
      ),
    }),
  },
  {
    id: "battle-focus-card-prayer",
    title: "Prayer audition",
    rationale:
      "Four listening options, including the original pair. Compare their character before choosing; no production replacement is installed.",
    candidates: clips({
      "music_and_outcomes/singing_bowl_strike_sustain_d_02__prismo_sound_singing_bowls__9c263c55e9a235f1.wav": audition(
        4.63,
        1.5,
      ),
      "music_and_outcomes/harp_01__existing_library_unattributed__5a40569f44e9180f.flac": audition(0, 1.5),
      "world/church_choir_dm__certified_audio_ambient_soundscapes__a47d5cbcd05115a4.flac": excerpt(
        0,
        1.5,
        "Additional listening option. First prominent event selected from signal levels, with 5 ms edge fades; unheard.",
      ),
      "magic/magspel_cast_casting_buff_hy_pc_005__existing_library_unattributed__bf0c54416d4acd6c.flac": excerpt(
        0.03,
        1.5,
        "Additional listening option. First prominent event selected from signal levels, with 5 ms edge fades; unheard.",
      ),
    }),
  },
  {
    id: "battle-focus-card-wishing-well",
    title: "Wishing Well audition",
    rationale:
      "Two source-specific alternatives for Wishing Well. These are unapproved listening candidates; no production replacement is installed.",
    candidates: clips({
      "magic/magspel_cast_casting_buff_hy_pc_004__existing_library_unattributed__fded9548efba5ccf.flac": audition(
        0.02,
        1.5,
      ),
      "magic/illusion_mystery_magical_water__sound_ex_machina_endless_drones__44c5b75bf0f94799.flac": audition(0, 1.5),
    }),
  },
  {
    id: "battle-focus-will-o-wisp",
    title: "Will-o'-Wisp companion",
    rationale: "A compact arcane cue supports the companion summon and cleansing turn effect.",
    candidates: clips({
      "magic/ghosts_spell_hocus_pocus_2_lr__articulated_sounds_ghosts__b861ccb684646844.flac": audition(0.88, 1.5),
      "magic/magspel_cast_casting_buff_hy_pc_001__existing_library_unattributed__6b612bab4fa9e078.flac": audition(
        0.05,
        1.5,
      ),
    }),
  },
  {
    id: "battle-focus-companion-library-owl",
    title: "Library Owl audition",
    rationale:
      "Two source-specific alternatives for Library Owl. These are unapproved listening candidates; no production replacement is installed.",
    candidates: clips({
      "magic/magic_generic_haunted_old_grimoire_open_flip_through_close_01__articulated_sounds_magic_elements_vol_1__f8eb76079359d8d6.flac":
        audition(0.28, 1.5),
      "items/catalogue_page_turn_9__touchdown_audio_the_white_stuff__8ee66c00b72cba10.wav": audition(0.38, 0.438),
    }),
  },
];
