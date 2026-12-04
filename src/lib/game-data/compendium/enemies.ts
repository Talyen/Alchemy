import * as assetRefs from "../assets";
import { enemyOfType, trait } from "../compendium-builders";

const normal = enemyOfType("normal");
const elite = enemyOfType("elite");
const boss = enemyOfType("boss");

// Shared wording stays consistent while each enemy keeps its own catalog object.
const sharedWeaknesses = {
  coldShocked: trait("minor-freeze-vulnerability", "Cold-Shocked", "Receives 30% more Freeze damage.", "negative"),
  thawing: trait("burn-vulnerability", "Thawing", "Receives 30% more Burn damage.", "negative"),
  kindling: trait("burn-vulnerability", "Kindling", "Receives 30% more Burn damage.", "negative"),
  profane: trait("holy-vulnerability", "Profane", "Receives 30% more Holy damage.", "negative"),
  cowardly: trait("cowardly", "Cowardly", "Deals 1 less damage below half Health.", "negative"),
  frail: trait("frail", "Frail", "Receives 30% more Physical damage.", "negative"),
  corrodible: trait("corrodible", "Corrodible", "Receives 30% more Poison damage.", "negative"),
  lumbering: trait("lumbering", "Lumbering", "Receives 30% more Stun damage.", "negative"),
  flickering: trait("flickering", "Flickering", "Losing Health reduces its next attack’s damage by 1.", "negative"),
  selfSacrifice: trait("self-sacrifice", "Self-Sacrifice", "Loses 1 Health after each attack hit.", "negative"),
  reckless: trait("reckless", "Reckless", "Receives 30% more Physical damage.", "negative"),
  faultLines: trait("fault-lines", "Fault Lines", "Receives 30% more Stun damage.", "negative"),
};

export const enemyBestiary = [
  boss(
    "forge-golem",
    ["sunder", "bash", "molten-bulwark"],
    [trait("rusting-carapace", "Stoke the Forge", "Gains 1 Forge every other turn."), sharedWeaknesses.coldShocked],
    { art: assetRefs.theForgeGolem },
  ),
  boss(
    "frostwarden",
    ["frostbolt", "cold-snap", "glacial-ward"],
    [
      trait("glacial-shell", "Glacial Surge", "Deals 1 additional Freeze damage and receives half Freeze damage."),
      sharedWeaknesses.thawing,
    ],
    { art: assetRefs.theFrostwarden },
  ),
  boss(
    "blight-treant",
    ["grasping-vines", "bloodthorn", "thorn-whip"],
    [
      trait("regeneration", "Rotting Regrowth", "Restores 1 Health each turn."),
      trait("brittle-bark", "Brittle Bark", "Receives 30% more Burn damage and 30% more Stun damage.", "negative"),
    ],
    { art: assetRefs.theBlightTreant },
  ),
  normal(
    "skeleton",
    ["slash", "bash", "block"],
    [trait("hollow-frame", "Hollow Frame", "Cannot be Leeched."), sharedWeaknesses.profane],
  ),
  normal(
    "goblin",
    ["stab", "slash", "block"],
    [trait("pilfer", "Pilfer", "Steals 1 Block before each attack hit."), sharedWeaknesses.cowardly],
  ),
  elite(
    "mimic",
    ["fangs", "bash", "block"],
    [trait("snap-shut", "Snap Shut", "Gains 1 Block after each attack hit."), sharedWeaknesses.kindling],
  ),
  elite(
    "mud-elemental",
    ["caustic-jab", "grasping-vines", "block"],
    [trait("regeneration", "Reform", "Restores 1 Health each turn."), sharedWeaknesses.coldShocked],
  ),
  elite(
    "necromancer",
    ["fangs", "bloodthorn", "rend"],
    [
      trait("soul-harvest", "Soul Harvest", "Below half Health, attack hits randomly Purge or Leech."),
      sharedWeaknesses.profane,
    ],
  ),
  elite(
    "plague-doctor",
    ["caustic-jab", "venom-fangs", "rend"],
    [
      trait("contagion", "Contagion", "Restores 1 Health whenever an opponent takes Poison damage."),
      sharedWeaknesses.frail,
    ],
  ),
  elite(
    "living-armor",
    ["slash", "shield-bash", "plate-mail"],
    [trait("living-armor", "Animated Plate", "Starts combat with 4 Armor."), sharedWeaknesses.corrodible],
  ),
  boss(
    "iron-bear",
    ["maul", "burning-blade", "pounce"],
    [trait("iron-hide", "Iron Hide", "Gains 1 Armor every other turn."), sharedWeaknesses.lumbering],
  ),
  elite(
    "fire-elemental",
    ["fireball", "cinderbloom", "molten-bulwark"],
    [
      trait("cinder-skin", "Cinder Skin", "Retaliates with 1 Burn damage every other turn."),
      sharedWeaknesses.coldShocked,
    ],
  ),
  elite(
    "frost-elemental",
    ["frostbolt", "cold-snap", "glacial-ward"],
    [trait("frost-elemental", "Deep Cold", "Deals 1 additional Freeze damage."), sharedWeaknesses.thawing],
  ),
  normal(
    "slime",
    ["venom-fangs", "caustic-jab", "block"],
    [trait("amorphous", "Gelatinous Body", "Receives 20% less Physical damage."), sharedWeaknesses.coldShocked],
  ),
  elite(
    "will-o-wisp",
    ["frostbolt", "lightning-bolt", "glacial-ward"],
    [trait("will-o-wisp", "Incorporeal", "Receives 30% less Physical damage."), sharedWeaknesses.flickering],
    { title: "Will-o-Wisp" },
  ),
  normal(
    "bandit",
    ["slash", "serrated-edge", "block"],
    [trait("bandit", "Ambush", "Its first landed hit deals double damage."), sharedWeaknesses.cowardly],
  ),
  elite(
    "ogre",
    ["bash", "sunder", "maul"],
    [trait("ogre", "Brute Force", "Physical attacks deal double damage to Block."), sharedWeaknesses.lumbering],
  ),
  normal(
    "fire-imp",
    ["fireball", "bellows-blast", "molten-bulwark"],
    [trait("fire-imp", "Cinder Touch", "Attack hits inflict 1 Burn."), sharedWeaknesses.coldShocked],
  ),
  elite(
    "hellhound",
    ["fangs", "burning-blade", "pounce"],
    [
      trait("hellhound", "Feed the Flames", "Deals 25% more damage against Burning heroes."),
      sharedWeaknesses.coldShocked,
    ],
  ),
  elite(
    "pyromancer",
    ["fireball", "cinderbloom", "sunburst"],
    [
      trait("pyromancer", "Pyromancy", "Deals 1 additional Burn damage against heroes who are not Burning."),
      sharedWeaknesses.frail,
    ],
  ),
  normal(
    "giant-spider",
    ["venom-fangs", "pounce", "caustic-jab"],
    [trait("giant-spider", "Venomous Bite", "Attack hits inflict 1 Poison."), sharedWeaknesses.kindling],
  ),
  elite(
    "giant-snake",
    ["venom-fangs", "caustic-jab", "rend"],
    [
      trait("giant-snake", "Corrosive Venom", "Poison removes 1 additional Block before damaging Health."),
      trait("cold-blooded", "Cold-Blooded", "Receives 30% more Freeze damage.", "negative"),
    ],
  ),
  elite(
    "blood-cultist",
    ["rend", "serrated-edge", "bloodthorn"],
    [
      trait("blood-cultist", "Blood Frenzy", "Deals 1 additional Bleed damage against Bleeding heroes."),
      sharedWeaknesses.selfSacrifice,
    ],
  ),
  normal(
    "dire-wolf",
    ["fangs", "rend", "pounce"],
    [
      trait("dire-wolf", "Scent of Blood", "Deals 1 additional damage against Bleeding heroes."),
      sharedWeaknesses.reckless,
    ],
  ),
  elite(
    "vampire",
    ["fangs", "rend", "bloodthorn"],
    [
      trait("vampire", "Blood Scent", "Attack hits deal 1 additional Bleed damage against heroes below half Health."),
      sharedWeaknesses.profane,
    ],
  ),
  boss(
    "blood-countess",
    ["fangs", "rend", "bloodthorn"],
    [
      trait("crimson-pulse", "Crimson Pulse", "Deals 1 Bleed damage every third turn."),
      trait("blood-countess", "Profane Blood", "Takes 3 Holy damage whenever the hero restores Health.", "negative"),
    ],
    { art: assetRefs.theBloodCountess },
  ),
  normal(
    "zealot",
    ["slash", "smite", "judgment"],
    [trait("zealot-enemy", "Fervor", "Holy hits grant 1 Forge."), sharedWeaknesses.selfSacrifice],
  ),
  elite(
    "cleric",
    ["judgment", "holy-radiance", "smite"],
    [trait("cleric", "Restoring Light", "Holy hits restore 1 Health."), sharedWeaknesses.frail],
  ),
  normal(
    "inquisitor",
    ["sunder", "judgment", "smite"],
    [
      trait("inquisitor", "Condemn", "Attack hits deal 1 additional Holy damage against heroes below half Health."),
      sharedWeaknesses.reckless,
    ],
  ),
  elite(
    "paladin",
    ["judgment", "shield-bash", "holy-radiance"],
    [trait("paladin", "Sacred Bulwark", "Holy and Stun hits grant 1 Block."), sharedWeaknesses.corrodible],
  ),
  boss(
    "seraph",
    ["smite", "judgment", "holy-radiance"],
    [
      trait("radiant-judgment", "Radiant Judgment", "Deals 1 Holy damage every other turn."),
      trait(
        "cracked-halo",
        "Cracked Halo",
        "Receives 2 additional damage from the second attack hit each turn.",
        "negative",
      ),
    ],
    { art: assetRefs.theSeraph },
  ),
  normal(
    "winter-wolf",
    ["fangs", "pounce", "frostbolt"],
    [trait("winter-wolf", "Winter’s Bite", "Attack hits deal 1 additional Freeze damage."), sharedWeaknesses.thawing],
  ),
  elite(
    "ice-wraith",
    ["frostbolt", "cold-snap", "glacial-ward"],
    [
      trait("ice-wraith", "Cold Embrace", "Restores 3 Health whenever the hero becomes Frozen."),
      sharedWeaknesses.profane,
    ],
  ),
  elite(
    "yeti",
    ["maul", "bash", "glacial-ward"],
    [trait("yeti", "Rimeguard", "Gains 1 Block whenever the hero becomes Frozen."), sharedWeaknesses.thawing],
  ),
  normal(
    "banshee",
    ["bash", "frostbolt", "cold-snap"],
    [trait("banshee", "Dread Wail", "Attack hits Purge a random beneficial effect."), sharedWeaknesses.profane],
  ),
  elite(
    "brawler",
    ["bash", "pounce", "block"],
    [
      trait("concussion", "Concussion", "Stun weakens the hero’s next attack by 25%."),
      trait("brawler", "Seeing Stars", "Its next attack deals half damage after recovering from Stun.", "negative"),
    ],
  ),
  elite(
    "stone-golem",
    ["bash", "shield-bash", "plate-mail"],
    [
      trait("stone-golem", "Bulwark Force", "Deals 1 additional damage while it has Block."),
      sharedWeaknesses.faultLines,
    ],
  ),
  normal(
    "earth-elemental",
    ["bash", "grasping-vines", "block"],
    [
      trait("earth-elemental", "Crushing Force", "Breaking hero Block deals 1 Physical damage."),
      sharedWeaknesses.faultLines,
    ],
  ),
  boss(
    "stone-titan",
    ["bash", "sunder", "shield-bash"],
    [
      trait("stone-titan", "Hardening Blows", "Stun hits grant 1 Armor."),
      trait("loose-rubble", "Loose Rubble", "Losing Health reduces its next attack’s damage by 1.", "negative"),
    ],
    { art: assetRefs.theStoneTitan },
  ),
];
