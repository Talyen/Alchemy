import type { LucideIcon } from "lucide-react";
import { Copy, Crosshair, Focus, Repeat, ShieldCheck } from "lucide-react";
import { keywordIcons } from "./config";
import { DAMAGE_TYPES, keywordDefinitions, type DamageType, type KeywordId } from "@/lib/game-data";

export interface AugmentDefinition {
  id: string;
  label: string;
  description: string;
  icon: LucideIcon;
  colorClass: string;
}

export const ARMED_PLAYER_CHIP_IDS = [
  "hawkEyeReady",
  "playNextCardTwice",
  "nextHitCrit",
  "nextPhysicalCrit",
  "nextHitLeech",
  "nextHitPoison",
  "nextHitPhysicalBonus",
  "nextPhysicalDealsBleed",
  "nextArcheryCardFree",
  "nextHolyCardFree",
  "nextNatureCardFree",
  "dodgeNextAttack",
  "dodgeNextAttackChance",
] as const;
export type ArmedFlagChipId = (typeof ARMED_PLAYER_CHIP_IDS)[number];
export type PendingPulseChipId = `pending-${DamageType}`;

const pendingPulseDefinitions = Object.fromEntries(
  DAMAGE_TYPES.map((damageType) => [
    `pending-${damageType}`,
    {
      id: `pending-${damageType}`,
      label: `Incoming ${keywordDefinitions[damageType].label}`,
      description: `${keywordDefinitions[damageType].label} damage hits this enemy at the start of your next turn.`,
      icon: keywordIcons[damageType],
      colorClass: keywordDefinitions[damageType].colorClass,
    } satisfies AugmentDefinition,
  ]),
) as Record<PendingPulseChipId, AugmentDefinition>;

function keywordAugment(keyword: KeywordId, label: string, description: string, icon = keywordIcons[keyword]) {
  return { label, description, icon, colorClass: keywordDefinitions[keyword].colorClass };
}

const fixedDefinitions = {
  poisonTrap: keywordAugment(
    "poison",
    "Poison Trap",
    "If the enemy attacks next turn, it takes Poison damage before its attack.",
    Crosshair,
  ),
  hawkEyeReady: keywordAugment(
    "holy",
    "Hawk Eye",
    "Hawk Eye makes your next attack a Critical Hit.",
    keywordIcons.archery,
  ),
  burnBonus: keywordAugment("burn", "Burn Bonus", "Burn damage from this enemy's attacks is increased."),
  freezeBonus: keywordAugment("freeze", "Freeze Bonus", "Freeze damage from this enemy's attacks is increased."),
  weakenNextAttack: keywordAugment("stun", "Weakened", "The enemy’s next attack deals half damage."),
  gutPunchReduction: keywordAugment("stun", "Weakened", "The next enemy hit deals less damage."),
  onAttackBleed: keywordAugment("bleed", "Retaliate", "This enemy takes Bleed damage after its next attack."),
  echo: keywordAugment("holy", "Echo", "Echo repeats an effect at the start of your next turn.", Repeat),
  ccImmunity: {
    label: "Control Immunity",
    description: "Control Immunity prevents Stun and Freeze buildup.",
    icon: ShieldCheck,
    colorClass: "text-zinc-400",
  },
  stunned: keywordAugment("stun", "Stunned", "Stunned combatants skip their next turn."),
  frozen: keywordAugment("freeze", "Frozen", "Frozen combatants skip their next turn."),
  playNextCardTwice: {
    label: "Shadowstep",
    description: "Shadowstep plays your next card twice.",
    icon: Copy,
    colorClass: "text-violet-300",
  },
  nextHitCrit: {
    label: "Predator's Focus",
    description: "Predator's Focus makes your next card hit a Critical Hit.",
    icon: Focus,
    colorClass: "text-amber-200",
  },
  nextPhysicalCrit: keywordAugment(
    "physical",
    "Riposte",
    "Riposte makes your next Physical attack a Critical Hit.",
    Focus,
  ),
  nextHitLeech: keywordAugment("leech", "Predator's Hunger", "Your next card hit gains Leech."),
  nextHitPoison: keywordAugment("poison", "Poison Dagger", "Your next attack deals Poison damage instead."),
  nextHitPhysicalBonus: keywordAugment("physical", "Opening", "Your next attack deals extra Physical damage."),
  nextPhysicalDealsBleed: keywordAugment(
    "bleed",
    "Parting Cut",
    "Your next Physical hit deals half its damage as extra Bleed damage.",
  ),
  nextArcheryCardFree: keywordAugment("archery", "Arrow Dance", "Your next Archery card costs no Mana."),
  nextHolyCardFree: keywordAugment("holy", "Divine Favor", "Your next Holy card costs no Mana."),
  nextNatureCardFree: keywordAugment("nature", "Windstep", "Your next Nature card costs no Mana."),
  dodgeNextAttack: keywordAugment("dodge", "Evasion", "Dodge the next incoming attack hit."),
  dodgeNextAttackChance: keywordAugment("dodge", "Elusive", "50% chance to Dodge the next attack."),
} satisfies Record<ArmedFlagChipId, Omit<AugmentDefinition, "id">> & Record<string, Omit<AugmentDefinition, "id">>;

export type AugmentId = keyof typeof fixedDefinitions | PendingPulseChipId;

export const augmentDefinitions: Record<AugmentId, AugmentDefinition> = {
  ...(Object.fromEntries(
    Object.entries(fixedDefinitions).map(([id, definition]) => [id, { ...definition, id }]),
  ) as Record<keyof typeof fixedDefinitions, AugmentDefinition>),
  ...pendingPulseDefinitions,
};
