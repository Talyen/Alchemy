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
    "phoenix-companion",
  ],
  "ice-throw-1.ogg": [
    "flash-freeze",
    "frostbolt",
    "cold-snap",
    "ray-of-frost",
    "stargaze",
    "blizzard",
    "frost-whelp-companion",
  ],
  "sword-attack-3.ogg": ["ice-pick", "stab"],
  "fit-hit-stun.ogg": ["gut-punch", "bash", "shield-bash", "blackjack", "pounce"],
  "fit-hit-piercing.ogg": [
    "bloodthorn",
    "serrated-edge",
    "hemorrhage",
    "maul",
    "rend",
    "poison-trap",
    "fester",
    "poison-dagger",
    "caustic-jab",
  ],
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
    "shield-scarab-companion",
  ],
  "stereo-forge.ogg": ["forge-armor", "smiths-kit", "anvil"],
  "swish-hit.ogg": ["skeleton-companion", "thorn-volley", "grasping-vines", "thorn-whip"],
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
  "bow-attack-02-d2ecb917-0-3000.ogg": ["hook-arrow", "concussive-shot", "bounty-shot", "gamblers-shot", "venom-arrow"],
  "texture-whoosh-02-fast-02-1c520254-0-835.ogg": ["decoy", "haste", "shadowstep", "feint"],
  "stereo-avatar.ogg": ["avatar"],
  "stereo-sanctified-plate.ogg": ["sanctified-plate"],
  "fit-hit-holy.ogg": ["tithe", "blessed-aegis", "holy-radiance", "smite", "judgment"],
  "stereo-prayer.ogg": ["prayer"],
  "stereo-wishing-well.ogg": ["wishing-well"],
  "stereo-will-o-wisp.ogg": ["will-o-wisp-companion"],
  "stereo-library-owl.ogg": ["library-owl-companion"],
  "stereo-plate-mail.ogg": ["plate-mail"],
  "stereo-food.ogg": ["apple", "bread", "mana-berries"],
  "coins-gather-quick.ogg": ["steal", "golden-retriever-companion"],
  "monster-bite-3-7193d1d8-0-1339.ogg": ["fangs", "venom-fangs", "pack-tactics", "predators-focus"],
  "stereo-wolf.ogg": ["wolf-companion", "sniff-out"],
  "swipe.ogg": ["lizard-scout-companion", "panther-companion", "fox-companion"],
  "buff-pickup-1.ogg": ["pixie-companion"],
  "strong-punch.ogg": ["sunder"],
  "stereo-dice.ogg": ["roll-the-dice"],
  "lightning-impact-ac84ed8a-0-2000.ogg": ["lightning-bolt"],
  "fireball-02-e587c4fa-0-3000.ogg": ["bellows-blast"],
  "bow-attack-01-626d2d6d-0-3000.ogg": ["serrated-arrowhead", "sap-arrow", "fire-arrow", "ice-shot", "lightning-arrow"],
  "fit-astral-bow-burn.ogg": ["astral-arrow"],
  "crystal-bulwark-soft-cast-4ab78de8-0-1600.ogg": ["crystal-bulwark"],
  "stereo-cleanse.ogg": ["cleanse"],
  "stereo-mana.ogg": ["crack-crystal", "mana-crystals", "mana-moth-companion"],
  "stereo-thorns.ogg": ["spiked-shield", "porcupine-quill"],
  "magic-ice-whoosh-ice-bloc-debris-01-2eb4176c-0-2352.ogg": ["glacial-ward"],
  "ground-impact-large-falling-rocks-various-04-2f578e6a-0-5305.ogg": ["earthquake", "meteor"],
  "energy-noise.ogg": ["mana-shield"],
  "gut-kick.ogg": ["bear-companion"],
  "stereo-ritual.ogg": ["blood-offering", "dark-pact", "faustian-bargain"],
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
  enemyHit: "stereo-body.ogg",
  playerHit: "stereo-impact.ogg",
  hitWeight: "stereo-hit-weight.ogg",
  blockAbsorb: "block-hold.ogg",
  blockBreak: "block-break.ogg",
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
  purge: "stereo-purge.ogg",
  stunProc: "fit-control-stun.ogg",
  freezeProc: "fit-control-freeze.ogg",
  burnTick: "fireball-1.ogg",
  poisonTick: "stereo-poison.ogg",
  bleedTick: "stereo-bleed.ogg",
  playerHeal: "fit-heal.ogg",
  cleanse: "stereo-cleanse.ogg",
  manaChange: "stereo-mana.ogg",
  blockGain: "sword-blocked-1.ogg",
  thornsGain: "stereo-thorns.ogg",
  consumeCard: "card-fan.ogg",
  drawCards: null,
  drawTransfer: "card-draw-2.ogg",
  endTurn: "stereo-turn.ogg",
  wishAppear: "stereo-wish.ogg",
  gainGold: "coins-gather-quick.ogg",
  deathsDoor: "horror-sting.ogg",
  sliceDeath: "sword-slice.ogg",
  dodge: "stereo-dodge.ogg",
  armorGain: "stereo-armor.ogg",
  armorStrip: null,
  forgeGain: "stereo-forge.ogg",
  wildfire: "fireball-1.ogg",
  shatter: "stereo-shatter.ogg",
  frostfire: "stereo-frostfire.ogg",
  rupture: "stereo-rupture.ogg",
  toxicShock: "stereo-toxic.ogg",
  consecration: "stereo-consecration.ogg",
  bloodboil: "stereo-bloodboil.ogg",
  haste: "texture-whoosh-02-fast-02-1c520254-0-835.ogg",
} as const satisfies Record<string, SoundCue>;

export const uiSounds = {
  gearMove: "stereo-gear.ogg",
  cardHover: null,
  cardDrag: "stereo-drag.ogg",
  screenTransition: null,
  toggleOn: "stereo-on.ogg",
  toggleOff: "stereo-off.ogg",
  error: "stereo-denied.ogg",
  shopBuy: "stereo-spend.ogg",
  shopRefresh: "stereo-refresh.ogg",
  shopRemove: "stereo-remove.ogg",
  campfireRest: "stereo-fire-lighting.ogg",
  alchemistMix: "brew-gather.ogg",
  talentUnlock: "stereo-reward.ogg",
  homesteadBuild: "stereo-homestead.ogg",
  corrupt: "corruption-gather.ogg",
  corruptBurst: "corruption-burst.ogg",
  transmuteGather: "transmute-gather.ogg",
  transmuteBurst: "transmute-burst.ogg",
  collectionPage: null,
  musicBoxMystery: "music-box-mystery.ogg",
  packOpen: "card-fan.ogg",
  salvage: "stereo-salvage.ogg",
  navigate: null,
  pause: null,
  selection: null,
  lootTick: "loot-tick.ogg",
  lootLand: "loot-land.ogg",
  talentStep1: "level-step-1.ogg",
  talentStep2: "level-step-2.ogg",
  talentStep3: "level-step-3.ogg",
  talentLevel1: "level-up-1.ogg",
  talentLevel2: "level-up-2.ogg",
  talentLevel3: "level-up-3.ogg",
  talentLevel4: "level-up-4.ogg",
  itemCollect: "item-collect.ogg",
  newRun: "harpsichord-chime-positive-f88163a6-0-1144.ogg",
  draftSelect: "stereo-pick.ogg",
  draftComplete: "harpsichord-chime-positive-f88163a6-0-1144.ogg",
  resumeRun: null,
  destructiveConfirm: "stereo-confirm.ogg",
  campBrew: "brew-gather.ogg",
  brewBurst: "brew-burst.ogg",
  transmuteSelect: "stereo-pick.ogg",
  corruptSelect: "stereo-pick.ogg",
  shopSelect: "stereo-pick.ogg",
  mapNode: "stereo-map.ogg",
  bond: "grand-piano-chime-positive-e36bc9a2-0-979.ogg",
  craft: "stereo-forge.ogg",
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
