import {
  offensiveAffix,
  defensiveAffix,
  offensiveUnique,
  defensiveUnique,
  flatDamageAffix,
  resistAffix,
  startOfCombatAffix,
  rollRange,
  ROLL_SMALL,
  ROLL_PERCENT,
  ROLL_MEDIUM,
  type AffixRowInput,
} from "./affix-definition";
import { AETHERWARD_MANA_REDUCTION_PERCENT, TITHEBOUND_FORGE_THRESHOLD } from "@/lib/game-constants";

const ASTRAL_BURN_POISON_BLEED_NATURE_ROLL = { ...ROLL_SMALL, astral: { min: 2, max: 3 } };
const ASTRAL_ARCHERY_DAMAGE_ROLL = { ...rollRange(2, 3, 4, 5), astral: { min: 3, max: 4 } };
const ASTRAL_BURN_PER_MANA_ROLL = { ...rollRange(5, 8, 8, 12), astral: { min: 8, max: 10 } };
const ASTRAL_WARDING_ROLL = { ...ROLL_SMALL, astral: { min: 2, max: 3 } };
const ASTRAL_ASHKEEPER_ROLL = { ...rollRange(1, 1, 1, 2), astral: { min: 1, max: 1 } };

// Order is part of seeded Gear generation. Presentation and manifest defaults
// derive from these same rows, without making combat depend on tooltip parsing.
export const gearAffixRows = [
  offensiveUnique(
    ["the-unclosing-wound", "The Unclosing Wound", "bleed", "physical"],
    ["bleedDecaysByHalf", "Enemy Bleed halves each turn instead of expiring"],
  ),
  offensiveUnique(
    ["kingbreaker", "Kingbreaker", "stun", "physical"],
    ["armorIncreasesStun", "Enemy Armor increases Stun damage instead of reducing it"],
  ),
  offensiveUnique(
    ["everkeen", "Everkeen", "forge", "physical"],
    ["forgeReadiesPhysicalRepeat", "Gaining Forge makes the next Physical card strike twice"],
  ),
  offensiveUnique(
    ["red-harvest", "Red Harvest", "physical", "bleed"],
    ["physicalCritDetonatesBleed", "Physical Critical Hits detonate Bleed"],
  ),
  offensiveUnique(
    ["oathkeeper", "Oathkeeper", "forge", "holy"],
    ["oathkeeperHolyAndBlock", "Holy damage is increased by 50% of Forge\nDamaging Holy attacks grant 1 Block"],
  ),
  offensiveUnique(
    ["the-patient-edge", "The Patient Edge", "forge", "physical"],
    ["forgeEveryThreeTurns", "Gain 1 Forge every 3 turns"],
  ),
  offensiveUnique(
    ["vipers-courtesy", "Viper’s Courtesy", "dodge", "poison"],
    ["dodgeReadiesVenomousHit", "After Dodging, the next Physical hit adds half its damage as Poison and Bleed"],
  ),
  offensiveUnique(
    ["the-lingering-bell", "The Lingering Bell", "stun", "holy"],
    ["retainStunBuildup", "Stunning an enemy preserves a quarter of its Stun buildup"],
  ),
  offensiveUnique(
    ["huntsmasters-call", "Huntsmaster’s Call", "archery", "companion"],
    ["archeryCritDrawsCompanion", "Archery Critical Hits draw a Companion card"],
  ),
  offensiveUnique(
    ["wrenflight", "Wrenflight", "archery", "dodge"],
    ["archeryDodgeAndDraw", "Archery grants 10% Dodge until next turn\nDodging draws an Archery card"],
  ),
  offensiveUnique(
    ["the-returning-gale", "The Returning Gale", "archery", "nature"],
    ["archeryEchoNextTurn", "Archery cards repeat their damage at half strength next turn"],
  ),
  offensiveUnique(
    ["the-final-spark", "The Final Spark", "mana", "burn"],
    ["lastManaElementalRepeat", "Once per turn, spend the last Mana to repeat a Burn or Freeze card’s damage"],
  ),
  defensiveUnique(
    ["laughing-guard", "Laughing Guard", "block", "dodge"],
    [
      "dodgeSpendsPreservedBlock",
      "Keep Block between turns\nDodging spends half the Block to deal that much Physical damage",
    ],
  ),
  defensiveUnique(
    ["the-knights-answer", "The Knight’s Answer", "block", "physical"],
    ["blockReadiesFreePhysical", "Blocking an attack makes the next Physical card free"],
  ),
  offensiveUnique(
    ["the-returning-flight", "The Returning Flight", "archery", "dodge"],
    ["recoverLastArcheryCard", "Each turn, recover the last Archery card played\nIt costs 1 less Mana"],
  ),
  offensiveUnique(
    ["threefold-grace", "Threefold Grace", "burn", "freeze"],
    ["elementalDamageManaChance", "Dealing Burn, Freeze, or Holy damage has a {value}% chance to restore 1 Mana", 10],
  ),
  offensiveUnique(
    ["bloodember-pendant", "Bloodember Pendant", "burn", "bleed"],
    ["sharedBurnBleedBonuses", "Burn and Bleed share their damage bonuses"],
  ),
  offensiveUnique(
    ["winters-credit", "Winter’s Credit", "freeze", "mana"],
    ["blockPaysFreezeMana", "Spend 3 Block per missing Mana for Freeze cards\nBlock depletion rewards do not trigger"],
  ),
  offensiveUnique(
    ["serpents-eye", "Serpent’s Eye", "poison", "archery"],
    ["poisonedAttacksPierce", "Attacks against Poisoned enemies ignore Armor and cannot be Dodged"],
  ),
  defensiveUnique(
    ["wildhearts-favor", "Wildheart’s Favor", "dodge", "nature"],
    ["dodgeReadiesNatureCrit", "Dodging makes the next Nature card free and guarantees its damage Critically Hits"],
  ),
  offensiveUnique(
    ["the-golden-crucible", "The Golden Crucible", "gold", "forge"],
    ["goldGrantsForgeAndHoly", "When you gain Gold in combat, gain 1 Forge\nHoly damage is increased by 50% of Forge"],
  ),
  flatDamageAffix("flat-physical", "Ironbound", "physical", "flatPhysicalDamage"),
  flatDamageAffix("flat-stun", "Concussive", "stun", "flatStunDamage"),
  flatDamageAffix("flat-holy", "Sanctified", "holy", "flatHolyDamage"),
  flatDamageAffix("flat-burn", "Blazing", "burn", "flatBurnDamage", ASTRAL_BURN_POISON_BLEED_NATURE_ROLL),
  flatDamageAffix("flat-poison", "Venomous", "poison", "flatPoisonDamage", ASTRAL_BURN_POISON_BLEED_NATURE_ROLL),
  flatDamageAffix("flat-bleed", "Serrated", "bleed", "flatBleedDamage", ASTRAL_BURN_POISON_BLEED_NATURE_ROLL),
  flatDamageAffix("flat-freeze", "Glacial", "freeze", "flatFreezeDamage"),
  flatDamageAffix("flat-nature", "Wildheart", "nature", "flatNatureDamage", ASTRAL_BURN_POISON_BLEED_NATURE_ROLL),
  startOfCombatAffix("start-block", "Bastioned", "block", "startBlock", rollRange(4, 6, 7, 9)),
  offensiveAffix(
    ["armor-pierce", "Piercing", "physical"],
    ["armorPiercing", rollRange(1, 2, 2, 4), "Ignore {value} enemy Armor"],
  ),
  offensiveAffix(
    ["damage-on-stun", "Stunning", "physical"],
    ["damageOnStunPhysical", ROLL_MEDIUM, "Deal {value} Physical damage when you Stun an enemy"],
  ),
  offensiveAffix(
    ["forge-on-stun", "Forged", "forge"],
    ["forgeOnStunChances", rollRange(25, 25, 50, 50), "Stunning an enemy has a {value}% chance to grant 1 Forge"],
  ),
  offensiveAffix(
    ["poison-leech", "Leeching", "leech", "poison"],
    ["poisonLeechChance", rollRange(5, 7, 8, 10), "Poison has a {value}% chance to Leech"],
  ),
  flatDamageAffix("companion-damage", "Packbound", "companion", "companionDamageBonus", rollRange(1, 2, 2, 4)),
  defensiveAffix(
    ["start-heal", "Vital", "health"],
    ["startHeal", ROLL_MEDIUM, "Restore {value} Health at the start of combat"],
  ),
  defensiveAffix(
    ["heal-on-kill", "Gravebound", "health"],
    ["healOnKill", ROLL_MEDIUM, "Restore {value} Health on kill"],
  ),
  startOfCombatAffix("start-forge", "Tempered", "forge", "startForge", rollRange(1, 1, 2, 2)),
  startOfCombatAffix("start-armor", "Plated", "armor", "startArmor", rollRange(1, 2, 2, 4)),
  defensiveAffix(
    ["block-on-stun", "Steadfast", "block"],
    ["blockOnStun", ROLL_MEDIUM, "If you have no Block, Stunning an enemy grants {value} Block"],
  ),
  offensiveAffix(
    ["mana-on-stun", "Arcane", "mana"],
    ["manaOnStun", rollRange(1, 1, 2, 2), "If you have no Mana, Stunning an enemy grants {value} Mana"],
  ),
  offensiveAffix(
    ["physical-bleed-chance", "Bloodletting", "bleed", "physical"],
    ["physicalBleedChance", rollRange(7, 8, 9, 10), "{value}% chance for Physical damage to Bleed"],
  ),
  offensiveAffix(
    ["burn-per-mana", "Pyric", "burn", "mana"],
    ["burnDamagePerManaPercent", ASTRAL_BURN_PER_MANA_ROLL, "Increases Burn damage by {value}% per Mana Crystal"],
  ),
  offensiveAffix(
    ["gold-on-wish", "Wishful", "gold", "wish"],
    ["goldOnWish", ROLL_SMALL, "When you Wish, sometimes gain {value} Gold (10% chance)"],
  ),
  offensiveAffix(
    ["burn-on-wish", "Wishfire", "burn", "wish"],
    ["burnOnWish", ROLL_SMALL, "When you Wish, deal {value} Burn damage to Burning enemies"],
  ),
  offensiveAffix(["gold-on-kill", "Greed", "gold"], ["goldOnKill", rollRange(4, 5, 6, 7), "Gain {value} Gold on kill"]),
  offensiveAffix(
    ["physical-stun-chance", "Thunderous", "stun", "physical"],
    ["physicalStunChance", rollRange(5, 10, 10, 15), "{value}% chance for Physical damage to also deal Stun damage"],
  ),
  offensiveAffix(
    ["nature-leech", "Sylvan", "leech", "nature"],
    ["natureLeechChance", rollRange(7, 8, 9, 10), "Nature damage has a {value}% chance to Leech"],
  ),
  offensiveAffix(
    ["forge-on-burn", "Emberforged", "forge", "burn"],
    [
      "forgeOnBurnVsUnburnedChances",
      rollRange(10, 10, 20, 20),
      "Burn damage against a non-Burning enemy has a {value}% chance to grant 1 Forge",
    ],
  ),
  offensiveAffix(
    ["draw-on-wish", "Fateful", "wish", "mana"],
    ["drawOnWish", rollRange(1, 1, 2, 2), "Draw {value} cards when you Wish"],
  ),
  defensiveAffix(
    ["consume-heal-bonus", "Nourishing", "consume", "health"],
    ["consumeHealBonusPercent", ROLL_PERCENT, "Increases Health restored by Consumed cards by {value}%"],
  ),
  flatDamageAffix("archery-damage", "Fletched", "archery", "flatArrowDamage", ASTRAL_ARCHERY_DAMAGE_ROLL),
  offensiveAffix(
    ["damage-on-freeze", "Shattering", "physical", "freeze"],
    ["damageOnFreezePhysical", ROLL_MEDIUM, "Deal {value} Physical damage when you Freeze an enemy"],
  ),
  defensiveAffix(
    ["heal-on-block-depleted", "Resolute", "health", "block"],
    ["blockDepletedHeal", rollRange(2, 3, 4, 5), "Restore {value} Health when Block is depleted"],
  ),
  defensiveAffix(
    ["health-on-wish", "Wishborn", "health", "wish"],
    ["healthOnWish", rollRange(2, 3, 4, 5), "When you Wish below half Health, restore {value} Health"],
  ),
  offensiveAffix(
    ["mana-on-wish", "Wishwoven", "mana", "wish"],
    ["manaOnWish", rollRange(1, 1, 2, 2), "When you Wish without Mana, gain {value} Mana"],
  ),
  defensiveAffix(
    ["start-freeze", "Bitter", "freeze"],
    ["startFreeze", rollRange(4, 5, 6, 7), "Deal {value} Freeze damage at the start of combat"],
  ),
  offensiveAffix(
    ["holy-from-block", "Aegis", "holy", "block"],
    ["holyDamageFromBlockPercent", ROLL_PERCENT, "Increases Holy damage by {value}% of Block"],
  ),
  offensiveAffix(
    ["leech-potency", "Sanguine", "leech"],
    ["leechHealBonusPercent", ROLL_PERCENT, "Leech restores {value}% more Health"],
  ),
  offensiveAffix(
    ["frozen-vulnerable", "Frigid", "freeze"],
    ["frozenEnemyDamageBonusPercent", ROLL_PERCENT, "Frozen enemies take {value}% more damage"],
  ),
  offensiveAffix(
    ["gold-blessed-holy", "Aureate", "holy", "gold"],
    ["holyDamageFromGoldPercent", rollRange(2, 3, 4, 5), "Increases Holy damage by {value}% of Gold"],
  ),
  resistAffix("resist-physical", "Stoneward", "physical", "resistPhysical"),
  resistAffix("resist-stun", "Unshaken", "stun", "resistStun"),
  resistAffix("resist-holy", "Shadowveiled", "holy", "resistHoly"),
  resistAffix("resist-burn", "Fireproof", "burn", "resistBurn"),
  resistAffix("resist-poison", "Antivenom", "poison", "resistPoison"),
  resistAffix("resist-bleed", "Scarbound", "bleed", "resistBleed"),
  resistAffix("resist-freeze", "Warmblooded", "freeze", "resistFreeze"),
  resistAffix("resist-nature", "Thornward", "nature", "resistNature"),
  defensiveAffix(
    ["health-per-turn", "Lifegiving", "health"],
    [
      "healthPerTurn",
      rollRange(1, 1, 1, 1),
      "At the start of each turn, restore {value} Health if you are below half Health",
    ],
  ),
  defensiveAffix(
    ["block-gain", "Warding", "block"],
    ["flatBlockGained", ASTRAL_WARDING_ROLL, "Increases Block gained by {value}"],
  ),
  defensiveAffix(
    ["gold-gain", "Prosperous", "gold"],
    ["goldGainPercent", ROLL_PERCENT, "Increases Gold gained by {value}%"],
  ),
  defensiveAffix(
    ["max-health", "Enduring", "health"],
    ["maxHealth", rollRange(7, 8, 9, 10), "Increases Health by {value}"],
  ),
  offensiveAffix(
    ["burn-on-consume", "Consuming", "consume", "burn"],
    ["burnOnConsume", rollRange(2, 3, 4, 6), "Burn cards with Consume deal {value} additional Burn damage"],
  ),
  offensiveAffix(
    ["archery-ignore-armor", "Armorbreaking", "archery", "physical"],
    ["archeryArmorPiercing", ROLL_SMALL, "Archery attacks ignore {value} Armor"],
  ),
  defensiveAffix(
    ["absorb-per-mana", "Aetherward", "mana", "block"],
    [
      "damageReductionPerMana",
      rollRange(1, 1, 1, 1),
      `Reduce damage taken by ${AETHERWARD_MANA_REDUCTION_PERCENT}% of full Mana Crystals, rounded`,
    ],
  ),
  defensiveAffix(
    ["heal-on-burn-death", "Cauterizing", "burn", "health"],
    ["healOnBurnEnemyDefeated", rollRange(4, 5, 6, 7), "Restore {value} Health when an enemy with Burn is defeated"],
  ),
  offensiveAffix(
    ["mana-on-leech-chance", "Siphoning", "leech", "mana"],
    ["manaOnLeechChance", ROLL_PERCENT, "Leech has a {value}% chance to restore 1 Mana"],
  ),
  offensiveAffix(
    ["poison-reduces-armor", "Corrosive", "poison", "armor"],
    ["poisonArmorShredChance", ROLL_PERCENT, "Poison has a {value}% chance to remove 1 Armor"],
  ),
  offensiveAffix(
    ["nature-mana-refund-chance", "Bloomwoven", "nature", "mana"],
    ["manaOnNatureDamageChance", ROLL_PERCENT, "Nature damage has a {value}% chance to restore 1 Mana"],
  ),
  offensiveAffix(
    ["burn-on-bleed", "Cinderbound", "bleed", "burn"],
    ["burnDamageBonusToBleedingPercent", ROLL_PERCENT, "Burn deals {value}% more damage to Bleeding enemies"],
  ),
  defensiveAffix(
    ["stun-on-block-hit", "Reactive", "block", "stun"],
    ["stunOnBlockDepleted", rollRange(2, 3, 4, 5), "Deal {value} Stun damage when Block is depleted"],
  ),
  defensiveAffix(
    ["companion-leech", "Kinbound", "companion", "health"],
    ["healOnCompanionAttack", ROLL_SMALL, "Below half Health, restore {value} Health when a Companion deals damage"],
  ),
  defensiveAffix(
    ["armor-on-cc", "Stalwart", "armor", "stun"],
    ["armorOnStunOrFreeze", ROLL_SMALL, "Gain {value} Armor when you are Stunned or Frozen"],
  ),
  startOfCombatAffix("start-thorns", "Thornwrought", "thorns", "startThorns", rollRange(1, 2, 3, 4), "armor"),
  flatDamageAffix("thorns-damage", "Barbed", "thorns", "flatThornsDamage", ROLL_SMALL, "nature"),
  defensiveAffix(
    ["thorns-on-block-depleted", "Briarward", "thorns", "block"],
    ["thornsOnBlockDepleted", rollRange(2, 3, 4, 5), "When Block is depleted, gain {value} Thorns"],
  ),
  offensiveAffix(
    ["forge-on-consume-burn", "Cinderfed", "consume", "burn"],
    [
      "forgeOnConsumeBurnCardChances",
      rollRange(25, 25, 50, 50),
      "Consuming a Burn card has a {value}% chance to grant 1 Forge",
    ],
  ),
  defensiveAffix(
    ["armor-on-thorns-damage", "Briarplate", "thorns", "armor"],
    ["armorOnThornsDamage", rollRange(1, 1, 2, 2), "When Thorns deal damage, gain {value} Armor"],
  ),
  offensiveAffix(
    ["mana-on-paid-consume", "Distilled", "consume", "mana"],
    ["manaOnPaidConsume", rollRange(1, 1, 1, 2), "When you Consume a card that cost Mana, restore {value} Mana"],
  ),
  offensiveAffix(
    ["poison-tick-on-consume", "Rotbloom", "consume", "poison"],
    ["poisonTickOnConsume", rollRange(1, 1, 1, 1), "When you Consume a card, Poison deals damage immediately"],
  ),
  offensiveAffix(
    ["draw-on-last-hand-consume", "Afterglow", "consume", "mana"],
    ["drawOnLastHandConsume", rollRange(1, 1, 1, 2), "Draw {value} cards when you Consume the last card in your hand"],
  ),
  defensiveAffix(
    ["block-on-companion-summon", "Packguard", "companion", "block"],
    ["blockOnCompanionSummon", rollRange(2, 3, 4, 5), "When you summon a Companion, gain {value} Block"],
  ),
  offensiveAffix(
    ["forge-on-companion-burning-damage", "Trailforged", "companion", "forge"],
    [
      "forgeOnCompanionDamageVsBurningChances",
      rollRange(10, 10, 20, 20),
      "Companion damage against a Burning enemy has a {value}% chance to grant 1 Forge",
    ],
  ),
  offensiveAffix(
    ["archery-draw-chance", "Quickfletched", "archery"],
    ["archeryDrawChance", ROLL_PERCENT, "Archery cards have a {value}% chance to draw a card"],
  ),
  defensiveAffix(
    ["block-on-archery-without-block", "Covering", "archery", "block"],
    [
      "blockOnArcheryWithoutBlock",
      rollRange(2, 3, 4, 5),
      "When you play an Archery card without Block, gain {value} Block",
    ],
  ),
  defensiveAffix(
    ["armor-gain", "Layered", "armor"],
    [
      "flatArmorGained",
      rollRange(1, 1, 1, 2),
      "The first time you gain Armor each turn, gain {value} additional Armor",
    ],
  ),
  defensiveAffix(
    ["armor-on-nature-card", "Ironroot", "armor", "nature"],
    ["armorOnNatureCard", rollRange(1, 1, 2, 2), "The first Nature card you play each turn grants {value} Armor"],
  ),
  defensiveAffix(
    ["block-on-wish", "Wishguard", "wish", "block"],
    ["blockOnWish", rollRange(1, 2, 2, 3), "When you Wish, gain {value} Block"],
  ),
  defensiveAffix(
    ["leech-block-chance", "Bloodward", "leech", "block"],
    ["leechBlockChance", ROLL_PERCENT, "Leech has a {value}% chance to also grant an equal amount of Block"],
  ),
  defensiveAffix(
    ["block-on-last-forge-spent", "Smithguard", "forge", "block"],
    ["blockOnForgeGain", rollRange(1, 1, 2, 2), "When you gain Forge, gain {value} Block"],
  ),
  offensiveUnique(
    ["wardbreaker-purge", "Wardbreaking", "stun"],
    ["attackPurgeOncePerTurn", "Once per turn, attacks Purge one beneficial status effect"],
  ),
  defensiveUnique(
    ["dance-of-blades", "Bladedance", "dodge", "physical"],
    ["dodgeDrawAndPlay", "When you Dodge, you have a 25% chance to draw and play a random card"],
  ),
  defensiveAffix(
    ["dodge-chance", "Elusive", "dodge"],
    ["dodgeChance", rollRange(1, 2, 2, 3), "Increases Dodge chance by {value}%"],
  ),
  defensiveAffix(
    ["dodge-block", "Nimble", "dodge"],
    ["blockOnDodge", rollRange(2, 3, 4, 5), "When you Dodge without Block, gain {value} Block"],
  ),
  defensiveAffix(
    ["dodge-heal", "Winded", "dodge"],
    ["healOnDodge", rollRange(1, 2, 2, 3), "When you Dodge below half Health, restore {value} Health"],
  ),
  defensiveAffix(
    ["dodge-armor", "Wardplate", "dodge"],
    ["armorOnDodge", rollRange(1, 2, 2, 3), "When you Dodge without Armor, gain {value} Armor"],
  ),
  offensiveAffix(
    ["dodge-riposte", "Riposting", "dodge"],
    ["physicalOnDodge", rollRange(2, 3, 4, 6), "When you Dodge, sometimes deal {value} Physical damage (50% chance)"],
  ),
  offensiveAffix(
    ["dodge-opening", "Opportunist", "dodge"],
    [
      "nextAttackPhysicalOnDodge",
      rollRange(2, 3, 4, 6),
      "The next attack deals {value} additional Physical damage after Dodging",
    ],
  ),
  offensiveUnique(
    ["dodge-crit", "Off-Balance", "dodge"],
    ["nextAttackCritOnDodge", "After Dodging, the next attack is guaranteed to Critically Hit"],
  ),
  offensiveAffix(
    ["dodge-bleed", "Fleeting", "dodge"],
    ["bleedOnDodge", rollRange(2, 3, 4, 5), "When you Dodge a Bleeding enemy, deal {value} Bleed damage"],
  ),
  offensiveUnique(
    ["bloodfire", "Bloodfire", "burn", "bleed"],
    [
      "burnBleedMirrorAndLeech",
      "Burn has a 20% chance to inflict Bleed, and vice versa\nBoth gain Leech against enemies already Burning and Bleeding",
    ],
  ),
  offensiveUnique(
    ["rimeheart", "Rimeheart", "freeze", "block"],
    [
      "freezeGrantsBlockAndMana",
      "While you have no Block, Freeze damage grants equal Block\nFreezing an enemy while you have no Mana restores Mana equal to half the Block",
    ],
  ),
  offensiveUnique(
    ["blackfletch", "Blackfletch", "archery", "poison"],
    [
      "archeryDetonateBleedPoison",
      "When an Archery hit leaves an enemy below 30% Health, detonate all remaining Bleed and Poison damage",
    ],
  ),
  offensiveUnique(
    ["twin-casting", "Twincasting", "burn", "freeze"],
    ["elementalTwinCasting", "Playing a Burn card draws a Freeze card, and vice versa"],
  ),
  defensiveUnique(
    ["saintfall", "Saintfall", "block", "holy"],
    [
      "saintfallRetribution",
      "When an enemy attack depletes your Block, deal {value} Holy damage to the attacker and restore {value} Health",
      4,
    ],
  ),
  offensiveUnique(
    ["golden-verdict", "Verdict", "holy", "stun"],
    ["holyStunBuildupGold", "Holy damage causes Stun buildup and steals {value} Gold when it Stuns an enemy"],
  ),
  defensiveAffix(
    ["thorns-on-nature-without-thorns", "Bramblecall", "thorns", "nature"],
    [
      "thornsOnNatureCardWithoutThorns",
      rollRange(1, 2, 2, 3),
      "When you play a Nature card without Thorns, gain {value} Thorns",
    ],
  ),
  offensiveAffix(
    ["poison-on-thorns-damage", "Spitebloom", "thorns", "poison"],
    ["poisonOnThornsDamage", rollRange(1, 2, 2, 3), "When Thorns deal damage, deal {value} Poison damage"],
  ),
  defensiveAffix(
    ["heal-on-combat-gold", "Gildmend", "gold", "health"],
    ["healOnCombatGoldGain", rollRange(1, 2, 2, 3), "When you gain Gold in combat, restore {value} Health"],
  ),
  offensiveAffix(
    ["gold-on-kill-with-forge", "Tithebound", "gold", "forge"],
    [
      "goldOnKillWithForge",
      rollRange(2, 2, 3, 3),
      `Gain {value} Gold when you defeat an enemy with at least ${TITHEBOUND_FORGE_THRESHOLD} Forge`,
    ],
  ),
  defensiveAffix(
    ["thorns-on-leech-without-thorns", "Bloodroot", "leech", "thorns"],
    [
      "thornsOnLeechWithoutThorns",
      rollRange(1, 2, 2, 3),
      "When Leech restores Health while you have no Thorns, gain {value} Thorns",
    ],
  ),
  offensiveAffix(
    ["stun-on-leech-below-half", "Heartshock", "leech", "stun"],
    [
      "stunOnLeechBelowHalfHealth",
      rollRange(1, 2, 2, 3),
      "When Leech restores Health while you are below half Health, deal {value} Stun damage",
    ],
  ),
  offensiveAffix(
    ["discount-on-empty-hand-wish", "Starcatcher", "wish", "mana"],
    [
      "nextCardDiscountOnEmptyHandWish",
      rollRange(1, 1, 1, 2),
      "When you Wish with an empty hand, the next card you play costs {value} less Mana",
    ],
  ),
  offensiveAffix(
    ["freeze-on-wish", "Starfall", "wish", "freeze"],
    ["freezeOnWish", rollRange(2, 3, 4, 5), "When you Wish, deal {value} Freeze damage"],
  ),
  defensiveAffix(
    ["armor-on-consume", "Ashkeeper", "consume", "armor"],
    ["armorOnConsume", ASTRAL_ASHKEEPER_ROLL, "When you Consume a card, gain {value} Armor"],
  ),
  offensiveAffix(
    ["holy-on-consume-without-mana", "Lastlight", "consume", "holy"],
    [
      "holyOnConsumeWithoutMana",
      rollRange(1, 2, 2, 3),
      "When you Consume a card while you have no Mana, deal {value} Holy damage",
    ],
  ),
  defensiveAffix(
    ["stun-on-armor-lost-to-attack", "Counterplate", "armor", "stun"],
    ["stunOnArmorLostToAttack", rollRange(2, 3, 4, 5), "Losing Armor to an attack deals {value} Stun damage"],
  ),
  offensiveAffix(
    ["nature-leech-vs-poisoned", "Rootmender", "nature", "leech"],
    [
      "natureLeechVsPoisoned",
      rollRange(20, 25, 30, 35),
      "Nature damage against Poisoned enemies has a {value}% chance to Leech",
    ],
  ),
  offensiveAffix(
    ["poison-bonus-vs-bleeding", "Venomtrail", "poison", "bleed"],
    ["poisonBonusVsBleeding", rollRange(1, 2, 2, 3), "Poison deals {value} additional damage against Bleeding enemies"],
  ),
  offensiveAffix(
    ["physical-leech-below-half", "Scarfeast", "physical", "leech"],
    [
      "physicalLeechBelowHalfHealth",
      rollRange(1, 1, 1, 1),
      "Physical attacks gain Leech while you're below half Health",
    ],
  ),
  defensiveAffix(
    ["block-on-holy-hit-without-block", "Hallowguard", "holy", "block"],
    [
      "blockOnHolyHitWithoutBlock",
      rollRange(2, 3, 4, 5),
      "When a Holy attack damages an enemy while you have no Block, gain {value} Block",
    ],
  ),
  offensiveAffix(
    ["holy-bonus-vs-stunned", "Hallowbreak", "holy", "stun"],
    ["holyBonusVsStunnedPercent", rollRange(20, 25, 30, 35), "Stunned enemies take {value}% more Holy damage"],
  ),
  defensiveAffix(
    ["thorns-on-retained-block", "Ironbriar", "thorns", "block"],
    ["thornsOnRetainedBlock", rollRange(1, 2, 2, 4), "Gain {value} Thorns each turn you retain Block"],
  ),
  defensiveAffix(
    ["heal-on-first-thorns-damage", "Spiteful", "thorns", "health"],
    [
      "healOnFirstThornsDamageEachTurn",
      rollRange(1, 3, 2, 4),
      "Restore {value} Health the first time Thorns deal damage each turn",
    ],
  ),
  defensiveAffix(
    ["thorns-damage-while-blocked", "Bristling", "thorns", "block"],
    ["thornsDamageWhileBlocked", rollRange(1, 3, 3, 5), "Increase Thorns damage by {value} while you have Block"],
  ),
  defensiveAffix(
    ["block-on-cleanse", "Clearheaded", "block", "holy"],
    ["blockOnCleanse", rollRange(1, 3, 3, 5), "Gain {value} Block when you Cleanse a harmful status"],
  ),
  defensiveAffix(
    ["heal-cleanse-chance", "Restorative", "health", "holy"],
    [
      "healCleanseChance",
      rollRange(8, 12, 15, 25),
      "Restoring Health has a {value}% chance to Cleanse a harmful status",
    ],
  ),
  defensiveAffix(
    ["mana-on-cleanse", "Solace", "mana", "holy"],
    ["manaOnCleanse", rollRange(1, 2, 1, 3), "Gain {value} Mana when you Cleanse a harmful status"],
  ),
  offensiveAffix(
    ["purge-on-first-paid-card", "Spellrending", "mana", "holy"],
    ["turnStartPurgeChance", rollRange(25, 25, 25, 25), "At turn start, 25% chance to Purge the enemy"],
  ),
  offensiveAffix(
    ["block-on-purge", "Unraveling", "block", "holy"],
    ["blockOnPurge", rollRange(1, 3, 3, 5), "Gain {value} Block when you Purge an enemy"],
  ),
  offensiveAffix(
    ["holy-on-purge", "Denouncing", "holy", "mana"],
    ["holyOnPurge", rollRange(1, 3, 3, 5), "Deal {value} Holy damage when you Purge an enemy"],
  ),
  defensiveAffix(
    ["burn-on-deaths-door-entry", "Emberwake", "burn", "leech"],
    ["burnOnDeathsDoorEntry", rollRange(2, 4, 5, 7), "Deal {value} Burn damage when you enter Death’s Door"],
  ),
  defensiveAffix(
    ["crit-on-deaths-door", "Lastwatch", "leech", "burn"],
    [
      "criticalChanceWhileDeathsDoor",
      rollRange(8, 12, 15, 25),
      "Gain {value}% Critical Hit chance while on Death's Door",
    ],
  ),
  defensiveAffix(
    ["heal-on-deaths-door-survival", "Rekindled", "health", "leech"],
    ["healOnDeathsDoorSurvival", rollRange(2, 4, 5, 7), "Restore {value} Health when you survive Death’s Door"],
  ),
  offensiveAffix(
    ["bleed-tick-vs-poisoned", "Infected", "bleed", "poison"],
    [
      "bleedTickBonusVsPoisoned",
      rollRange(1, 2, 2, 3),
      "Bleed damage over time deals {value} additional damage to Poisoned enemies",
    ],
  ),
  offensiveAffix(
    ["burn-tick-vs-poisoned", "Ashen Wake", "burn", "poison"],
    [
      "burnTickBonusVsPoisoned",
      rollRange(1, 2, 2, 3),
      "Burn damage over time deals {value} additional damage to Poisoned enemies",
    ],
  ),
  offensiveAffix(
    ["bleed-tick-vs-burning", "Cauterize", "bleed", "burn"],
    [
      "bleedTickBonusVsBurning",
      rollRange(1, 2, 2, 3),
      "Bleed damage over time deals {value} additional damage to Burning enemies",
    ],
  ),
  offensiveAffix(
    ["freeze-attack-vs-burning", "Frostburn", "freeze", "burn"],
    [
      "freezeAttackBonusVsBurning",
      rollRange(1, 2, 3, 4),
      "Freeze attacks deal {value} additional damage to Burning enemies",
    ],
  ),
  offensiveAffix(
    ["attack-vs-low-health", "Executioner’s", "physical"],
    [
      "attackBonusVsLowHealth",
      rollRange(2, 3, 3, 4),
      "Attacks deal {value} additional damage to enemies below 30% Health",
    ],
  ),
  offensiveAffix(
    ["attack-vs-stunned", "Dazed", "stun"],
    ["attackBonusVsStunned", rollRange(2, 3, 3, 4), "Attacks deal {value} additional damage to Stunned enemies"],
  ),
  defensiveAffix(
    ["dodge-below-half-health", "Blur", "dodge", "health"],
    ["dodgeChanceBelowHalfHealth", rollRange(3, 5, 6, 8), "Gain {value}% Dodge chance while below half Health"],
  ),
  defensiveAffix(
    ["block-on-paid-card-without-block", "Spellguard", "mana", "block"],
    [
      "blockOnPaidCardWithoutBlock",
      rollRange(1, 2, 2, 3),
      "Playing a card that spends Mana while you have no Block grants {value} Block",
    ],
  ),
  defensiveAffix(
    ["block-on-mana-restore-without-block", "Arcane Ward", "mana", "block"],
    [
      "blockOnManaRestoreWithoutBlock",
      rollRange(1, 2, 2, 3),
      "Restoring Mana while you have no Block grants {value} Block",
    ],
  ),
  defensiveAffix(
    ["heal-on-first-quarter-health", "Second Wind", "health"],
    [
      "healOnFirstQuarterHealth",
      rollRange(6, 8, 10, 12),
      "Restore {value} Health the first time you fall below 25% Health each combat",
    ],
  ),
  defensiveAffix(
    ["block-on-deaths-door-entry", "Deathgrip", "block", "health"],
    ["blockOnDeathsDoorEntry", rollRange(4, 6, 7, 9), "Gain {value} Block when you enter Death’s Door"],
  ),
  offensiveAffix(
    ["purge-on-stun", "Disrupting", "stun", "holy"],
    [
      "purgeOnStunChance",
      rollRange(20, 25, 30, 35),
      "When you Stun an enemy, {value}% chance to Purge one beneficial status",
    ],
  ),
  offensiveAffix(
    ["next-stun-attack-on-dodge", "Whiplash", "stun", "dodge"],
    [
      "nextStunAttackBonusOnDodge",
      rollRange(2, 3, 4, 5),
      "After Dodging, the next Stun attack deals {value} additional damage",
    ],
  ),
  offensiveAffix(
    ["attack-vs-full-health", "Firstblood", "physical", "health"],
    [
      "attackBonusVsFullHealth",
      rollRange(2, 3, 4, 5),
      "Attacks deal {value} additional damage to enemies at full Health",
    ],
  ),
  offensiveAffix(
    ["archery-vs-poisoned", "Venomflight", "archery", "poison"],
    [
      "archeryAttackBonusVsPoisoned",
      rollRange(2, 3, 4, 5),
      "Archery attacks deal {value} additional damage to Poisoned enemies",
    ],
  ),
  offensiveAffix(
    ["holy-attack-vs-burning", "Sunscorched", "holy", "burn"],
    [
      "holyAttackBonusVsBurning",
      rollRange(1, 2, 2, 3),
      "Holy attacks deal {value} additional damage to Burning enemies",
    ],
  ),
  offensiveAffix(
    ["freeze-attack-with-block", "Iceguard", "freeze", "block"],
    [
      "freezeAttackBonusWithBlock",
      rollRange(1, 2, 2, 3),
      "Freeze attacks deal {value} additional damage while you have Block",
    ],
  ),
  offensiveAffix(
    ["companion-vs-bleeding", "Bloodscent", "companion", "bleed"],
    [
      "companionDamageBonusVsBleeding",
      rollRange(1, 2, 2, 3),
      "Companions deal {value} additional damage to Bleeding enemies",
    ],
  ),
  defensiveAffix(
    ["block-gain-below-half-health", "Last Bastion", "block", "health"],
    [
      "blockGainBonusBelowHalfHealth",
      rollRange(2, 3, 3, 4),
      "Increases Block gained by {value} while below half Health",
    ],
  ),
  defensiveAffix(
    ["healing-below-half-health", "Mending", "health"],
    [
      "healingBonusBelowHalfHealth",
      rollRange(1, 2, 2, 3),
      "Healing restores {value} additional Health while below half Health",
    ],
  ),
  defensiveAffix(
    ["attack-reduction-without-mana", "Spentward", "mana"],
    [
      "enemyAttackReductionWithoutMana",
      rollRange(1, 1, 1, 2),
      "Enemy attacks deal {value} less damage while you have no Mana",
    ],
  ),
  offensiveAffix(
    ["blood-groove", "Blood Groove", "bleed"],
    [
      "bleedAttackBonusVsUnbled",
      rollRange(1, 1, 2, 3),
      "Bleed attacks deal {value} additional damage to enemies without Bleed",
    ],
  ),
  offensiveAffix(
    ["red-temper", "Red Temper", "leech"],
    [
      "attackLeechOverflowBlockCap",
      rollRange(1, 2, 3, 4),
      "Excess Leech healing grants up to {value} Block per attack",
    ],
  ),
  offensiveAffix(
    ["bell-metal", "Bell-Metal", "stun", "block"],
    [
      "stunBuildupOnFullBlock",
      rollRange(1, 2, 3, 4),
      "When your Block absorbs an entire hit, add {value} buildup to your next Stun attack",
    ],
  ),
  offensiveAffix(
    ["banked-ember", "Banked Ember", "burn"],
    ["firstBurnTickPreserve", rollRange(1, 1, 2, 3), "New Burn loses up to {value} fewer stacks on its first tick"],
  ),
  offensiveAffix(
    ["tolltaker", "Tolltaker", "gold"],
    [
      "goldTheftBlockBypass",
      rollRange(1, 2, 3, 5),
      "Stealing Gold lets your next landed attack ignore up to {value} Block",
    ],
  ),
  defensiveAffix(
    ["deepwell", "Deepwell", "mana", "block"],
    [
      "fullManaBlockRetentionPercent",
      rollRange(60, 64, 65, 70),
      "If you end your turn with full Mana, retain {value}% of remaining Block",
    ],
  ),
  offensiveUnique(
    ["blood-channel", "Blood Channel", "physical", "bleed"],
    [
      "physicalDamageFromEnemyBleedPercent",
      "Physical attacks deal additional damage equal to {value}% of the enemy's Bleed",
      25,
    ],
  ),
  offensiveUnique(
    ["flashwick", "Flashwick", "burn", "consume"],
    ["consumeBurnIgnoresBlock", "Burn attacks from Consume cards ignore Block"],
  ),
  offensiveUnique(
    ["cold-kiln", "Cold Kiln", "freeze", "burn"],
    [
      "blockedFreezeBuildupAgainstBurning",
      "Against Burning enemies, half the Freeze damage absorbed by Block still adds Freeze buildup",
    ],
  ),
  offensiveUnique(
    ["breachcall", "Breachcall", "archery", "companion"],
    [
      "companionArcheryBlockDamageMultiplier",
      "While you have a Companion, Archery deals double damage to enemy Block",
      2,
    ],
  ),
  offensiveUnique(
    ["shatterbell", "Shatterbell", "stun", "freeze"],
    ["stunSpendsFreezeBuildup", "Stun attacks convert half the enemy's Freeze buildup into additional Stun damage"],
  ),
  defensiveUnique(
    ["book-of-offerings", "Book of Offerings", "wish", "consume"],
    ["wishGuaranteesConsume", "Wish always includes a Consume card when one is available"],
  ),
  defensiveUnique(
    ["stillwater-bastion", "Stillwater Bastion", "block", "mana"],
    ["blockProtectedPerUnspentMana", "Each unspent Mana preserves {value} Block between turns", 2],
  ),
  offensiveUnique(
    ["last-word", "Last Word", "archery"],
    [
      "lastArcheryDamagePercent",
      "Archery cards deal {value}% more damage if you have no other Archery cards in hand",
      50,
    ],
  ),
  defensiveUnique(
    ["briarjack", "Briarjack", "thorns", "armor"],
    ["thornsDamageFromArmor", "Thorns deal additional damage equal to half your Armor"],
  ),
  defensiveUnique(
    ["hushweave", "Hushweave", "dodge", "consume"],
    ["dodgePerConsumedCard", "Increases Dodge chance by {value}% for each card you've Consumed this combat", 2],
  ),
  defensiveUnique(
    ["kilnplate", "Kilnplate", "armor", "forge"],
    ["physicalArmorWithForgePercent", "While you have Forge, Armor reduces {value}% more Physical damage", 50],
  ),
  defensiveUnique(
    ["heartglass-plate", "Heartglass Plate", "armor", "health"],
    ["statusArmorAtFullHealth", "At full Health, half your Armor mitigates Burn, Bleed, and Poison damage over time"],
  ),
  offensiveUnique(
    ["blood-hunger", "Blood Hunger", "leech", "health"],
    [
      "leechDamageBelowHalfHealthPercent",
      "While below half Health, your attacks with Leech deal {value}% more damage",
      25,
    ],
  ),
  defensiveUnique(
    ["borrowed-time", "Borrowed Time", "freeze", "mana"],
    [
      "manaAfterFrozenEnemySkip",
      "If the enemy skips a turn while Frozen, start your next turn with {value} extra Mana",
    ],
  ),
  offensiveUnique(
    ["venombriar", "Venombriar", "poison", "thorns"],
    ["poisonDamageFromThornsPercent", "Poison attacks deal additional damage equal to {value}% of your Thorns", 25],
  ),
  offensiveUnique(
    ["the-gilded-seal", "The Gilded Seal", "holy", "gold"],
    ["goldPreparesHolyCrit", "After you gain Gold in combat, your next Holy attack is guaranteed to Critically Hit"],
  ),
  offensiveUnique(
    ["the-second-salute", "The Second Salute", "bleed", "dodge"],
    ["bleedOnEnemyDodge", "When an enemy Dodges your Bleed attack, apply {value} Bleed", 3],
  ),
  offensiveUnique(
    ["the-reapers-due", "The Reaper’s Due", "bleed", "leech"],
    ["bleedTickLeechPercent", "Your Bleed ticks Leech for {value}% of the damage they deal", 25],
  ),
  offensiveUnique(
    ["bramblewake", "Bramblewake", "archery", "thorns"],
    ["thornsFromBlockedArchery", "Gain Thorns equal to half the Archery damage absorbed by enemy Block"],
  ),
  offensiveUnique(
    ["the-fixed-star", "The Fixed Star", "wish"],
    ["wishUpgradesTopCard", "When you Wish, upgrade the top card of your draw pile for this battle"],
  ),
  offensiveUnique(
    ["the-second-dose", "The Second Dose", "consume", "poison"],
    [
      "poisonDecayReductionPerConsumed",
      "Enemy Poison loses {value} fewer stack per tick for each card you’ve Consumed this combat",
      1,
    ],
  ),
  defensiveUnique(
    ["ironwood-gate", "Ironwood Gate", "thorns", "armor"],
    ["dodgeNatureFromThornsWithArmor", "While you have Armor, Dodging deals Nature damage equal to your Thorns"],
  ),
  defensiveUnique(
    ["blacksteel-mail", "Blacksteel Mail", "armor", "forge"],
    ["blockFromForgeOnArmorDecay", "When an enemy hit wears down your Armor, gain Block equal to your Forge"],
  ),
  defensiveUnique(
    ["frostscript", "Frostscript", "freeze", "mana"],
    ["turnEndFreezeFromMana", "When you end your turn, deal Freeze damage equal to half your unspent Mana"],
  ),
  defensiveUnique(
    ["the-pilgrims-vow", "The Pilgrim’s Vow", "holy", "health"],
    ["holyHitCleanseAtFullHealth", "At full Health, Cleanse a harmful status when your Holy attack damages the enemy"],
  ),
  defensiveUnique(
    ["emberkeeper", "Emberkeeper", "consume", "burn"],
    ["blockFromEnemyBurnOnConsume", "When you Consume a card, gain Block equal to half the enemy’s Burn"],
  ),
  offensiveUnique(
    ["paid-in-full", "Paid in Full", "gold", "mana"],
    ["manaOnGoldTheft", "Stealing Gold restores {value} Mana", 1],
  ),
  offensiveUnique(
    ["wingbeat", "Wingbeat", "companion", "nature"],
    ["companionNatureFollowUp", "When your Companion deals damage, deal half that amount as additional Nature damage"],
  ),
] as const satisfies readonly AffixRowInput[];

export type GearAffixId = (typeof gearAffixRows)[number]["id"];
export type GearAffixEffectKey = (typeof gearAffixRows)[number]["effectKey"];
