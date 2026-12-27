import { MIXED_POTION_CARD_ID } from "../game-constants";
import { isMixedPotionCard } from "../game-data";
import type { Screen } from "../routing/screens";

// Null keeps a semantic event available while explicitly choosing silence.
type SoundCue = string | null;

// Each recording owns the cards that use it. A card listed under multiple
// recordings gets those variants in declaration order.
const cardsBySound = {
  "fireball-1.ogg": [
    "slow-fuse",
    "rekindle",
    "pass-the-flame",
    "fireball",
    "burning-blade",
    "cinderbloom",
    "cauterize",
    "sunburst",
    "kindling",
    "phoenix-feather",
    "combustion",
    "pixie-dust",
  ],
  "ice-throw-1.ogg": ["flash-freeze", "frostbolt", "cold-snap", "ray-of-frost", "stargaze", "blizzard"],
  "sword-attack-3.ogg": ["ice-pick", "stab"],
  "fit-hit-stun.ogg": ["gut-punch", "bash", "shield-bash", "blackjack", "pounce"],
  "fit-hit-piercing.ogg": ["bloodthorn", "serrated-edge", "hemorrhage", "maul", "rend"],
  "battle-focus-purge-01-ef2ba588-0-1500.ogg": ["purifying-light", "exorcism"],
  "sword-blocked-1.ogg": [
    "stand-firm",
    "blood-brambles",
    "hedgehog-companion",
    "block",
    "briar-shield",
    "thorn-mail",
    "molten-bulwark",
    "golden-plate",
  ],
  "ilmarinen-blacksmith-forge-hammer-anvil-strik-0f11505a-0-432.ogg": ["forge-armor", "smiths-kit", "anvil"],
  "swish-hit.ogg": ["skeleton-companion"],
  "fit-heal.ogg": ["stitch-up", "soothing-balm", "heal", "panacea-potion"],
  "ice-in-water.ogg": [
    "reserve",
    "health-potion",
    "mana-potion",
    "stoneskin-potion",
    "acid-potion",
    "luck-potion",
    "wishing-potion",
    "mixed-potion",
    "smelling-salts",
    "quench",
  ],
  "music-box-mystery.ogg": ["coin-offering", "wish"],
  "sword-attack-1.ogg": ["claim-bounty", "slash"],
  "bow-attack-02-d2ecb917-0-3000.ogg": ["hook-arrow", "concussive-shot", "bounty-shot", "gamblers-shot"],
  "texture-whoosh-02-fast-02-1c520254-0-835.ogg": ["decoy", "haste", "shadowstep", "feint"],
  "battle-focus-church-choir-dm-a47d5cbc-0-2500.ogg": ["avatar"],
  "battle-focus-arcane-metal-01-5abcc0c6-250-1500.ogg": ["sanctified-plate"],
  "fit-hit-holy.ogg": ["tithe", "blessed-aegis", "holy-radiance", "smite", "judgment"],
  "battle-focus-church-choir-dm-a47d5cbc-0-1500.ogg": ["prayer"],
  "battle-focus-illusion-mystery-magical-water-44c5b75b-0-1500.ogg": ["wishing-well"],
  "battle-focus-magspel-cast-casting-buff-hy-pc-6b612bab-50-1500.ogg": ["will-o-wisp-companion"],
  "battle-focus-magic-generic-haunted-old-grimoire-open-f8eb7607-280-1500.ogg": ["library-owl-companion"],
  "plate-mail-gear-movement-fcea0d3b.ogg": ["plate-mail"],
  "bread-curst-bite-mouth-close-chew-crunch-vari-fefd384f-0-1440.ogg": ["apple", "bread", "mana-berries"],
  "coins-gather-quick.ogg": ["steal"],
  "monster-bite-3-7193d1d8-0-1339.ogg": ["fangs", "venom-fangs", "pack-tactics", "predators-focus"],
  "efx-int-mutt-growl-42-b-ef1caab1-0-2443.ogg": ["wolf-companion", "sniff-out"],
  "swipe.ogg": ["lizard-scout-companion", "panther-companion", "fox-companion"],
  "buff-pickup-1.ogg": ["pixie-companion"],
  "strong-punch.ogg": ["sunder"],
  "dice-roll-01-b4d30a6d-0-430.ogg": ["roll-the-dice"],
  "lightning-impact-ac84ed8a-0-2000.ogg": ["lightning-bolt"],
  "fireball-02-e587c4fa-0-3000.ogg": ["bellows-blast"],
  "bow-attack-01-626d2d6d-0-3000.ogg": ["serrated-arrowhead", "sap-arrow"],
  "fit-astral-bow-burn.ogg": ["astral-arrow"],
  "crystal-bulwark-soft-cast-4ab78de8-0-1600.ogg": ["crystal-bulwark"],
  "workbench-cleanse.ogg": ["cleanse"],
  "workbench-mana.ogg": ["crack-crystal", "mana-crystals", "mana-moth-companion"],
  "workbench-thorns.ogg": ["spiked-shield", "porcupine-quill"],
  "workbench-fire-arrow.ogg": ["fire-arrow"],
  "workbench-ice-shot.ogg": ["ice-shot"],
  "workbench-storm-arrow.ogg": ["lightning-arrow"],
  "workbench-venom-arrow.ogg": ["venom-arrow"],
  "workbench-blight.ogg": ["poison-trap", "fester", "poison-dagger", "caustic-jab"],
  "workbench-vines.ogg": ["thorn-volley", "grasping-vines", "thorn-whip"],
  "workbench-ward.ogg": ["glacial-ward"],
  "workbench-quake.ogg": ["earthquake"],
  "workbench-meteor.ogg": ["meteor"],
  "workbench-shield.ogg": ["mana-shield"],
  "workbench-bear.ogg": ["bear-companion"],
  "workbench-phoenix.ogg": ["phoenix-companion"],
  "workbench-hound.ogg": ["golden-retriever-companion"],
  "workbench-whelp.ogg": ["frost-whelp-companion"],
  "workbench-scarab.ogg": ["shield-scarab-companion"],
  "workbench-ritual.ogg": ["blood-offering", "dark-pact", "faustian-bargain"],
} satisfies Record<string, [string, ...string[]]>;

function indexCardSounds(): Record<string, string[]> {
  const byCard = new Map<string, string[]>();
  for (const [file, ids] of Object.entries(cardsBySound)) {
    for (const id of ids) {
      const sounds = byCard.get(id);
      if (sounds) sounds.push(file);
      else byCard.set(id, [file]);
    }
  }
  return Object.fromEntries(byCard);
}

export const cardSounds: Readonly<Record<string, readonly string[]>> = indexCardSounds();

export const battleEventSounds = {
  enemyHit: "workbench-body.ogg",
  playerHit: "workbench-impact.ogg",
  blockAbsorb: "workbench-parry.ogg",
  hitCritical: "fit-hit-critical.ogg",
  hitBurnCritical: "fit-hit-burn-critical.ogg",
  hitFreezeCritical: "fit-hit-freeze-critical.ogg",
  hitStunCritical: "fit-hit-stun-critical.ogg",
  hitPiercingCritical: "fit-hit-piercing-critical.ogg",
  hitHolyCritical: "fit-hit-holy-critical.ogg",
  slashCritical: "fit-attack-slash-critical.ogg",
  stabCritical: "fit-attack-stab-critical.ogg",
  astralBurn: "fit-astral-bow-burn.ogg",
  astralFreeze: "fit-astral-bow-freeze.ogg",
  astralPiercing: "fit-astral-bow-piercing.ogg",
  astralBurnCritical: "fit-astral-bow-burn-critical.ogg",
  astralFreezeCritical: "fit-astral-bow-freeze-critical.ogg",
  astralPiercingCritical: "fit-astral-bow-piercing-critical.ogg",
  hitBurn: "fireball-1.ogg",
  hitFreeze: "ice-throw-1.ogg",
  hitStun: "fit-hit-stun.ogg",
  hitPiercing: "fit-hit-piercing.ogg",
  hitHoly: "fit-hit-holy.ogg",
  purge: "workbench-purge.ogg",
  stunProc: "workbench-stun.ogg",
  freezeProc: "fit-control-freeze.ogg",
  burnTick: "workbench-ember.ogg",
  poisonTick: "workbench-poison.ogg",
  bleedTick: "workbench-bleed.ogg",
  playerHeal: "fit-heal.ogg",
  cleanse: "workbench-cleanse.ogg",
  manaChange: "workbench-mana.ogg",
  blockGain: "sword-blocked-1.ogg",
  thornsGain: "workbench-thorns.ogg",
  consumeCard: "card-fan.ogg",
  drawCards: null,
  drawTransfer: "workbench-draw.ogg",
  endTurn: "workbench-turn.ogg",
  wishAppear: "harpsichord-mystery.ogg",
  gainGold: "coins-gather-quick.ogg",
  deathsDoor: "horror-sting.ogg",
  sliceDeath: "sword-slice.ogg",
  dodge: "fit-dodge.ogg",
  armorGain: "workbench-armor.ogg",
  armorStrip: null,
  forgeGain: "ilmarinen-blacksmith-forge-hammer-anvil-strik-0f11505a-0-432.ogg",
  wildfire: "fireball-1.ogg",
  shatter: "workbench-shatter.ogg",
  frostfire: "workbench-frostfire.ogg",
  rupture: "workbench-rupture.ogg",
  toxicShock: "workbench-toxic.ogg",
  consecration: "workbench-consecration.ogg",
  venomflash: "workbench-venom.ogg",
  haste: "texture-whoosh-02-fast-02-1c520254-0-835.ogg",
} as const satisfies Record<string, SoundCue>;

export const uiSounds = {
  gearMove: "workbench-gear.ogg",
  cardHover: null,
  cardDrag: "whoosh-1.ogg",
  screenTransition: null,
  toggleOn: "workbench-on.ogg",
  toggleOff: "workbench-off.ogg",
  error: "workbench-denied.ogg",
  shopBuy: "workbench-spend.ogg",
  shopRefresh: "workbench-refresh.ogg",
  shopRemove: "workbench-remove.ogg",
  campfireRest: "fire-lighting.ogg",
  alchemistMix: "workbench-mix.ogg",
  talentUnlock: "fit-talent-unlock.ogg",
  homesteadBuild: "fit-homestead-build.ogg",
  corrupt: "dark-spell-life-tap-03-dd1d0dd1-0-2754.ogg",
  collectionPage: null,
  musicBoxMystery: "music-box-mystery.ogg",
  packOpen: "card-fan.ogg",
  salvage: "fit-item-salvage.ogg",
  navigate: null,
  pause: "workbench-pause.ogg",
  selection: "workbench-select.ogg",
  newRun: "harpsichord-chime-positive-f88163a6-0-1144.ogg",
  draftSelect: "workbench-pick.ogg",
  draftComplete: "harpsichord-chime-positive-f88163a6-0-1144.ogg",
  resumeRun: null,
  destructiveConfirm: "harpsichord-negative-quick-fd60821c-0-1146.ogg",
  campBrew: "workbench-brew.ogg",
  transmuteSelect: "workbench-pick.ogg",
  corruptSelect: "workbench-pick.ogg",
  shopSelect: "workbench-pick.ogg",
  mapNode: "workbench-map.ogg",
  bond: "grand-piano-chime-positive-e36bc9a2-0-979.ogg",
  craft: "ilmarinen-blacksmith-forge-hammer-anvil-strik-0f11505a-0-432.ogg",
} as const satisfies Record<string, SoundCue>;

export const stingerSounds = {
  victory: "fit-victory.ogg",
  defeat: "harpsichord-defeated.ogg",
  runVictory: "music-box-level-complete-062b379c-0-4197.ogg",
} as const satisfies Record<string, SoundCue>;

export const screenAmbienceSounds = {
  campfire: "burning-house-t4-fire-low-intensity-with-crac-69b70331-0-12000.ogg",
  "labyrinth-map": "atmo-eerie-cave-water-drips-emptyness-howling-f2038732-0-12000.ogg",
  mystery: "atmo-eerie-cave-water-drips-emptyness-howling-f2038732-0-12000.ogg",
} as const satisfies Partial<Record<Screen, string>>;

export type UISound = keyof typeof uiSounds;

const NO_CARD_SOUNDS: readonly string[] = Object.freeze([]);

export function getCardSounds(cardId: string): readonly string[] {
  const key = isMixedPotionCard({ id: cardId }) ? MIXED_POTION_CARD_ID : cardId;
  return Object.hasOwn(cardSounds, key) ? cardSounds[key]! : NO_CARD_SOUNDS;
}

let registeredSoundFiles: readonly string[] | undefined;

export function allRegisteredSoundFiles(): string[] {
  // Registrations are authored module data; callers still receive their own array.
  registeredSoundFiles ??= [
    ...new Set(
      [
        ...Object.keys(cardsBySound),
        ...Object.values(battleEventSounds),
        ...Object.values(uiSounds),
        ...Object.values(stingerSounds),
        ...Object.values(screenAmbienceSounds),
      ].filter((name): name is string => typeof name === "string"),
    ),
  ];
  return [...registeredSoundFiles];
}
