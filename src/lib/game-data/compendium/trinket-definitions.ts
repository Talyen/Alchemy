// Keep mechanics and their descriptions together. Row order controls seeded offers.
function defineTrinket<Id extends string, Effects extends Record<string, number | boolean>>(
  id: Id,
  title: string,
  effects: Effects,
  describe: (effects: Effects) => string,
) {
  return {
    id,
    title,
    effects,
    describe: (values: Record<string, number | boolean | undefined>) => describe(values as Effects),
  };
}

export const trinketDefinitions = [
  defineTrinket(
    "brass-censer",
    "Brass Censer",
    { brassCenserProcChance: 20 },
    (effects) => `Holy damage has a ${effects.brassCenserProcChance}% chance to also Burn or Leech`,
  ),
  defineTrinket(
    "tattered-pages",
    "Tattered Pages",
    { tatteredPagesBurnDrawChance: 10 },
    (effects) => `Burn damage has a ${effects.tatteredPagesBurnDrawChance}% chance to draw a card`,
  ),
  defineTrinket(
    "meteorite",
    "Meteorite",
    { firstBurnDoubled: true },
    () => "Your first Burn card hit each combat is doubled",
  ),
  defineTrinket(
    "bone-charm",
    "Bone Charm",
    { boneCharmHealOnKill: 3 },
    (effects) => `Restore ${effects.boneCharmHealOnKill} Health when you defeat an enemy`,
  ),
  defineTrinket(
    "obsidian-hammer",
    "Obsidian Hammer",
    { forgeStunThreshold: 5, forgeStunAmount: 2 },
    (effects) =>
      `At ${effects.forgeStunThreshold} or more Forge, your first damaging Physical hit each turn deals ${effects.forgeStunAmount} additional Stun damage`,
  ),
  defineTrinket(
    "icy-heart",
    "Icy Heart",
    { frozenHeartDamage: 6 },
    (effects) => `When you Freeze an enemy, deal ${effects.frozenHeartDamage} Physical damage`,
  ),
  defineTrinket(
    "ironwood-buckler",
    "Ironwood Buckler",
    { ironwoodBucklerThornsOnBlock: 1 },
    (effects) => `Gain ${effects.ironwoodBucklerThornsOnBlock} Thorns when you gain Block`,
  ),
  defineTrinket(
    "runic-quill",
    "Runic Quill",
    { runicQuillDrawOnConsume: 1 },
    ({ runicQuillDrawOnConsume: cards }) => `Draw ${cards === 1 ? "a card" : `${cards} cards`} when you Consume`,
  ),
  defineTrinket(
    "sin-eaters-lantern",
    "Sin-Eater's Lantern",
    { sinEaterHealOnHarmfulStatusRemove: 6 },
    (effects) => `Gain ${effects.sinEaterHealOnHarmfulStatusRemove} Health when you remove a harmful status effect`,
  ),
  defineTrinket(
    "vanguards-crest",
    "Vanguard's Crest",
    { vanguardCrestForgeOnBlockAbsorb: 1 },
    (effects) =>
      `Once per turn, gain ${effects.vanguardCrestForgeOnBlockAbsorb} Forge when your Block fully absorbs an attack`,
  ),
  defineTrinket(
    "parasitic-bloom",
    "Parasitic Bloom",
    { parasiticBloomLeechChance: 10 },
    (effects) => `Poison has a ${effects.parasiticBloomLeechChance}% chance to Leech`,
  ),
  defineTrinket(
    "cutpurse-knife",
    "Cutpurse Knife",
    { cutpurseGoldChance: 10 },
    (effects) => `Bleed damage has a ${effects.cutpurseGoldChance}% chance to steal Gold`,
  ),
  defineTrinket(
    "wishing-well-coin",
    "Wishing Well Coin",
    { wishingWellGoldOnWish: 3 },
    (effects) => `When you Wish, also gain ${effects.wishingWellGoldOnWish} Gold`,
  ),
  defineTrinket(
    "merchants-favor",
    "Merchant's Favor",
    { merchantsFavorDiscount: 7 },
    (effects) => `Your first purchase at each shop costs ${effects.merchantsFavorDiscount} less Gold`,
  ),
  defineTrinket(
    "plague-doctors-mask",
    "Plague Doctor's Mask",
    { plagueDoctorPoisonCleanse: 2 },
    (effects) =>
      `At the start of your turn, Cleanse up to ${effects.plagueDoctorPoisonCleanse} Poison and deal half the amount cleansed as Poison damage`,
  ),
  defineTrinket(
    "mortar-and-pestle",
    "Mortar and Pestle",
    { mortarPestlePoisonOnPotionUse: 1 },
    (effects) => `Deal ${effects.mortarPestlePoisonOnPotionUse} Poison damage when you use a Potion`,
  ),
  defineTrinket(
    "sundering-charm",
    "Sundering Charm",
    { sunderingArmorPiercing: 2 },
    (effects) => `Your Physical and Stun damage removes ${effects.sunderingArmorPiercing} enemy Armor`,
  ),
  defineTrinket(
    "resonant-chimes",
    "Resonant Chimes",
    { resonantChimeCardsRequired: 3, resonantChimeMana: 1 },
    (effects) =>
      `Once per turn, restore ${effects.resonantChimeMana} Mana after playing ${effects.resonantChimeCardsRequired} or more cards`,
  ),
  defineTrinket(
    "smugglers-map",
    "Smuggler's Map",
    { smugglersMapGoldBonus: 2 },
    (effects) => `Gold rewards from combat are increased by ${effects.smugglersMapGoldBonus}`,
  ),
  defineTrinket(
    "groves-favor",
    "Grove's Favor",
    { grovesFavorThornsOnHealthRestore: 1 },
    (effects) => `Gain ${effects.grovesFavorThornsOnHealthRestore} Thorns when you restore Health`,
  ),
  defineTrinket(
    "companions-collar",
    "Companion's Collar",
    { companionDamageBonus: 1 },
    (effects) => `Increases Companion damage by ${effects.companionDamageBonus}`,
  ),
  defineTrinket(
    "frozen-pocketwatch",
    "Frozen Pocketwatch",
    { freezeDurationExtension: 1 },
    (effects) => `Freeze effects last ${effects.freezeDurationExtension} turn longer`,
  ),
  defineTrinket(
    "thunderstone",
    "Thunderstone",
    { thunderstoneDamageOnStun: 6 },
    (effects) => `When you Stun an enemy, deal ${effects.thunderstoneDamageOnStun} Nature damage`,
  ),
  defineTrinket(
    "lucky-clover",
    "Lucky Clover",
    { luckyCloverGoldChance: 10 },
    (effects) =>
      `Nature damage has a ${effects.luckyCloverGoldChance}% chance to grant Gold equal to enemy Health lost`,
  ),
  defineTrinket(
    "dancers-slipper",
    "Dancer's Slipper",
    { dodgeChanceWithMana: 10 },
    (effects) => `Gain ${effects.dodgeChanceWithMana}% Dodge chance while you have Mana`,
  ),
  defineTrinket(
    "rivet-punch",
    "Rivet Punch",
    { cardArmorWithForge: 1 },
    (effects) => `While you have Forge, gain ${effects.cardArmorWithForge} additional Armor from cards`,
  ),
  defineTrinket(
    "packhunters-fletching",
    "Packhunter's Fletching",
    { archeryDamageWithCompanion: 1 },
    (effects) =>
      `Your Archery cards deal ${effects.archeryDamageWithCompanion} additional damage while you have a Companion`,
  ),
  defineTrinket(
    "quench-tongs",
    "Quench Tongs",
    { detonateBurnOnFreeze: true },
    () => "When you Freeze an enemy, detonate its Burn",
  ),
  defineTrinket(
    "bloodglass-lancet",
    "Bloodglass Lancet",
    { bleedOnCardHealthCost: 1 },
    (effects) => `When you pay Health for a card, add ${effects.bleedOnCardHealthCost} Bleed to the enemy`,
  ),
  defineTrinket(
    "barbed-fang",
    "Barbed Fang",
    { cardPoisonBuildupAgainstBleeding: 1 },
    (effects) =>
      `Poison hits from your cards add ${effects.cardPoisonBuildupAgainstBleeding} extra Poison to Bleeding enemies`,
  ),
  defineTrinket(
    "purifying-salts",
    "Purifying Salts",
    { cleanseOnPotionHealing: true },
    () => "Cleanse a harmful status effect when a Potion restores your Health",
  ),
  defineTrinket(
    "oracles-mirror",
    "Oracle's Mirror",
    { extraCardWishChoices: 1 },
    (effects) => `When you Wish with a card, see ${effects.extraCardWishChoices} additional choice`,
  ),
  defineTrinket(
    "camp-kettle",
    "Camp Kettle",
    { healOnCampfireBrew: 4 },
    (effects) => `Restore ${effects.healOnCampfireBrew} Health when you Brew at a Campfire`,
  ),
  defineTrinket(
    "handlers-glove",
    "Handler's Glove",
    { armorOnCompanionSummon: 2 },
    (effects) => `Gain ${effects.armorOnCompanionSummon} Armor when you summon a Companion`,
  ),
  defineTrinket(
    "guards-pennant",
    "Guard's Pennant",
    { openingHandIncludesBlock: true },
    () => "Your opening hand includes a Block card",
  ),
  defineTrinket(
    "crystal-cradle",
    "Crystal Cradle",
    { manaOnCardCrystalGain: 1 },
    (effects) => `When a card grants you a Mana Crystal, restore ${effects.manaOnCardCrystalGain} additional Mana`,
  ),
  defineTrinket(
    "menders-bobbin",
    "Mender's Bobbin",
    { additionalCardHealing: 1 },
    (effects) => `Your healing cards restore ${effects.additionalCardHealing} additional Health`,
  ),
];
