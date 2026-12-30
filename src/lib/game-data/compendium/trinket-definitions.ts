import { titleFromSlug } from "../catalog-title";

// Keep mechanics and their descriptions together. Row order controls seeded offers.
function defineTrinket<Id extends string, Effects extends Record<string, number | boolean>>(
  id: Id,
  effects: Effects,
  description: string | ((effects: Effects) => string),
  title = titleFromSlug(id),
) {
  return {
    id,
    title,
    effects,
    describe: (values: Record<string, number | boolean | undefined>) =>
      typeof description === "string" ? description : description(values as Effects),
  };
}

export const trinketDefinitions = [
  defineTrinket(
    "brass-censer",
    { brassCenserProcChance: 20 },
    (effects) => `Holy damage has a ${effects.brassCenserProcChance}% chance to also Burn or Leech`,
  ),
  defineTrinket(
    "tattered-pages",
    { tatteredPagesBurnDrawChance: 10 },
    (effects) => `Burn damage has a ${effects.tatteredPagesBurnDrawChance}% chance to draw a card`,
  ),
  defineTrinket("meteorite", { firstBurnDoubled: true }, "Your first Burn card hit each combat is doubled"),
  defineTrinket(
    "bone-charm",
    { boneCharmHealOnKill: 3 },
    (effects) => `Restore ${effects.boneCharmHealOnKill} Health when you defeat an enemy`,
  ),
  defineTrinket(
    "obsidian-hammer",
    { forgeStunThreshold: 5, forgeStunAmount: 2 },
    (effects) =>
      `At ${effects.forgeStunThreshold} or more Forge, your first damaging Physical hit each turn deals ${effects.forgeStunAmount} additional Stun damage`,
  ),
  defineTrinket(
    "icy-heart",
    { frozenHeartDamage: 6 },
    (effects) => `When you Freeze an enemy, deal ${effects.frozenHeartDamage} Physical damage`,
  ),
  defineTrinket(
    "ironwood-buckler",
    { ironwoodBucklerThornsOnBlock: 1 },
    (effects) => `Gain ${effects.ironwoodBucklerThornsOnBlock} Thorns when you gain Block`,
  ),
  defineTrinket(
    "runic-quill",
    { runicQuillDrawOnConsume: 1 },
    ({ runicQuillDrawOnConsume: cards }) => `Draw ${cards === 1 ? "a card" : `${cards} cards`} when you Consume`,
  ),
  defineTrinket(
    "sin-eaters-lantern",
    { sinEaterHealOnHarmfulStatusRemove: 6 },
    (effects) => `Gain ${effects.sinEaterHealOnHarmfulStatusRemove} Health when you remove a harmful status effect`,
    "Sin-Eater's Lantern",
  ),
  defineTrinket(
    "vanguards-crest",
    { vanguardCrestForgeOnBlockAbsorb: 1 },
    (effects) =>
      `Once per turn, gain ${effects.vanguardCrestForgeOnBlockAbsorb} Forge when your Block fully absorbs an attack`,
    "Vanguard's Crest",
  ),
  defineTrinket(
    "parasitic-bloom",
    { parasiticBloomLeechChance: 10 },
    (effects) => `Poison has a ${effects.parasiticBloomLeechChance}% chance to Leech`,
  ),
  defineTrinket(
    "cutpurse-knife",
    { cutpurseGoldChance: 10 },
    (effects) => `Bleed damage has a ${effects.cutpurseGoldChance}% chance to steal Gold`,
  ),
  defineTrinket(
    "wishing-well-coin",
    { wishingWellGoldOnWish: 3 },
    (effects) => `When you Wish, also gain ${effects.wishingWellGoldOnWish} Gold`,
  ),
  defineTrinket(
    "merchants-favor",
    { merchantsFavorDiscount: 7 },
    (effects) => `Your first purchase at each shop costs ${effects.merchantsFavorDiscount} less Gold`,
    "Merchant's Favor",
  ),
  defineTrinket(
    "plague-doctors-mask",
    { plagueDoctorPoisonCleanse: 2 },
    (effects) =>
      `At the start of your turn, Cleanse up to ${effects.plagueDoctorPoisonCleanse} Poison and deal half the amount cleansed as Poison damage`,
    "Plague Doctor's Mask",
  ),
  defineTrinket(
    "mortar-and-pestle",
    { mortarPestlePoisonOnPotionUse: 1 },
    (effects) => `Deal ${effects.mortarPestlePoisonOnPotionUse} Poison damage when you use a Potion`,
    "Mortar and Pestle",
  ),
  defineTrinket(
    "sundering-charm",
    { sunderingArmorPiercing: 2 },
    (effects) => `Your Physical and Stun damage removes ${effects.sunderingArmorPiercing} enemy Armor`,
  ),
  defineTrinket(
    "resonant-chimes",
    { resonantChimeCardsRequired: 3, resonantChimeMana: 1 },
    (effects) =>
      `Once per turn, restore ${effects.resonantChimeMana} Mana after playing ${effects.resonantChimeCardsRequired} or more cards`,
  ),
  defineTrinket(
    "smugglers-map",
    { smugglersMapGoldBonus: 2 },
    (effects) => `Gold rewards from combat are increased by ${effects.smugglersMapGoldBonus}`,
    "Smuggler's Map",
  ),
  defineTrinket(
    "groves-favor",
    { grovesFavorThornsOnHealthRestore: 1 },
    (effects) => `Gain ${effects.grovesFavorThornsOnHealthRestore} Thorns when you restore Health`,
    "Grove's Favor",
  ),
  defineTrinket(
    "companions-collar",
    { companionDamageBonus: 1 },
    (effects) => `Increases Companion damage by ${effects.companionDamageBonus}`,
    "Companion's Collar",
  ),
  defineTrinket(
    "frozen-pocketwatch",
    { freezeDurationExtension: 1 },
    (effects) => `Freeze effects last ${effects.freezeDurationExtension} turn longer`,
  ),
  defineTrinket(
    "thunderstone",
    { thunderstoneDamageOnStun: 6 },
    (effects) => `When you Stun an enemy, deal ${effects.thunderstoneDamageOnStun} Nature damage`,
  ),
  defineTrinket(
    "lucky-clover",
    { luckyCloverGoldChance: 10 },
    (effects) =>
      `Nature damage has a ${effects.luckyCloverGoldChance}% chance to grant Gold equal to enemy Health lost`,
  ),
  defineTrinket(
    "dancers-slipper",
    { dodgeChanceWithMana: 10 },
    (effects) => `Gain ${effects.dodgeChanceWithMana}% Dodge chance while you have Mana`,
    "Dancer's Slipper",
  ),
  defineTrinket(
    "rivet-punch",
    { cardArmorWithForge: 1 },
    (effects) => `While you have Forge, gain ${effects.cardArmorWithForge} additional Armor from cards`,
  ),
  defineTrinket(
    "packhunters-fletching",
    { archeryDamageWithCompanion: 1 },
    (effects) =>
      `Your Archery cards deal ${effects.archeryDamageWithCompanion} additional damage while you have a Companion`,
    "Packhunter's Fletching",
  ),
  defineTrinket(
    "quench-tongs",
    { tickBurnOnFreeze: true },
    "When you Freeze an enemy, its Burn ticks immediately without losing stacks",
  ),
  defineTrinket(
    "bloodglass-lancet",
    { bleedOnCardHealthCost: 1 },
    (effects) => `When you pay Health for a card, add ${effects.bleedOnCardHealthCost} Bleed to the enemy`,
  ),
  defineTrinket(
    "barbed-fang",
    { cardPoisonBuildupAgainstBleeding: 1 },
    (effects) =>
      `Poison hits from your cards add ${effects.cardPoisonBuildupAgainstBleeding} extra Poison to Bleeding enemies`,
  ),
  defineTrinket(
    "purifying-salts",
    { cleanseOnPotionUse: true },
    "Cleanse a harmful status effect when you use a Potion",
  ),
  defineTrinket(
    "oracles-mirror",
    { extraCardWishChoices: 1 },
    (effects) => `When you Wish with a card, see ${effects.extraCardWishChoices} additional choice`,
    "Oracle's Mirror",
  ),
  defineTrinket(
    "camp-kettle",
    { healOnCampfireBrew: 4 },
    (effects) => `Restore ${effects.healOnCampfireBrew} Health when you Brew at a Campfire`,
  ),
  defineTrinket(
    "handlers-glove",
    { armorOnCompanionSummon: 2 },
    (effects) => `Gain ${effects.armorOnCompanionSummon} Armor when you summon a Companion`,
    "Handler's Glove",
  ),
  defineTrinket(
    "guards-pennant",
    { openingHandIncludesBlockGrant: true },
    "Your opening hand includes a card that grants Block",
    "Guard's Pennant",
  ),
  defineTrinket(
    "crystal-cradle",
    { drawOnCardCrystalGain: true },
    "When a card grants you a Mana Crystal, draw a card",
  ),
  defineTrinket(
    "menders-bobbin",
    { additionalCardHealing: 1 },
    (effects) => `Your healing cards restore ${effects.additionalCardHealing} additional Health`,
    "Mender's Bobbin",
  ),
];
