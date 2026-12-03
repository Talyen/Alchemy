import { ART_PRESETS } from "./asset-constants.mjs";
import { artGroup } from "./art-group.mjs";
import { toGearTarget } from "./gear-filenames.mjs";

function gearVariants(names, extension = "jpeg") {
  return artGroup(
    { folder: "Items/Equipment", preset: ART_PRESETS.gear },
    names.flatMap((name) =>
      ["Astral", "Basic"].map((rarity) => [`${name}/${name} - ${rarity}.${extension}`, toGearTarget(name, rarity)]),
    ),
  );
}

// Explicit item selection; both variants use the canonical Gear filename owner.
export const gearAssets = [
  ...artGroup({ folder: "Items/Equipment/Unique", preset: ART_PRESETS.gear }, [
    ["Blood Channel.png", "gear-blood-channel.webp"],
    ["Flashwick.png", "gear-flashwick.webp"],
    ["Cold Kiln.png", "gear-cold-kiln.webp"],
    ["Breachcall.png", "gear-breachcall.webp"],
    ["Shatterbell.png", "gear-shatterbell.webp"],
    ["Book of Offerings.png", "gear-book-of-offerings.webp"],
    ["Stillwater Bastion.png", "gear-stillwater-bastion.webp"],
    ["Last Word.png", "gear-last-word.webp"],
    ["Briarjack.png", "gear-briarjack.webp"],
    ["Hushweave.png", "gear-hushweave.webp"],
    ["Kilnplate.png", "gear-kilnplate.webp"],
    ["Heartglass Plate.png", "gear-heartglass-plate.webp"],
    ["Blood Hunger.png", "gear-blood-hunger.webp"],
    ["Borrowed Time.png", "gear-borrowed-time.webp"],
    ["Venombriar.png", "gear-venombriar.webp"],
    ["The Gilded Seal.png", "gear-the-gilded-seal.webp"],
  ]),
  ...gearVariants(["Crossbow", "Dagger", "Double Axe", "Emerald Amulet", "Emerald Ring", "Flail"]),
  ...artGroup({ folder: "Interface/Gear Slots", preset: ART_PRESETS.gear }, [
    ["Accessory Slot.jpeg", "gear-slot-accessory.webp"],
    ["Body Slot.jpeg", "gear-slot-body.webp"],
    ["Trinket Slot.jpeg", "gear-slot-trinket.webp"],
    ["Weapon Slot.jpeg", "gear-slot-weapon.webp"],
  ]),
  ...gearVariants([
    "Greatsword",
    "Hatchet",
    "Kite Shield",
    "Leather Armor",
    "Leather Buckler",
    "Longbow",
    "Longsword",
    "Mace",
    "Maul",
    "Plate Armor",
    "Quiver",
    "Recurve Bow",
    "Ruby Amulet",
    "Ruby Ring",
    "Sapphire Amulet",
    "Sapphire Ring",
    "Shortbow",
    "Shortsword",
    "Spellbook",
    "Staff",
    "Topaz Amulet",
    "Topaz Ring",
    "Wand",
  ]),
  ...gearVariants(
    [
      "Ashen Coat",
      "Chainmail",
      "Coin Brooch",
      "Dueling Rapier",
      "Falconer’s Whistle",
      "Harvest Scythe",
      "Pilgrim’s Mantle",
      "Runeweave Robe",
      "Star Astrolabe",
      "Thornbow",
      "Thornwood Shield",
      "Venom Flask",
    ],
    "png",
  ),
];
