import { PERCENT_DENOMINATOR } from "../game-constants";
import { applyPercentReduction, halveRounded } from "./amount-helpers";
import type { DamageType, TalentEffectManifest } from "@/lib/game-data";
import type { GearEffectManifest } from "@/lib/gear";
import type { BattleSnapshot } from "./types/state-types";

type NumericKey<T> = { [K in keyof T]: T[K] extends number ? K : never }[keyof T];
type BooleanKey<T> = { [K in keyof T]: T[K] extends boolean ? K : never }[keyof T];
interface DamageModifierSources {
  talentBonus?: NumericKey<TalentEffectManifest>;
  gearBonus: NumericKey<GearEffectManifest>;
  gearResistance: NumericKey<GearEffectManifest>;
  talentReduction?: NumericKey<TalentEffectManifest>;
  talentHalfDamage?: BooleanKey<TalentEffectManifest>;
}

/** Source manifests retain their save shape; common damage modifiers share one typed vocabulary. */
const DAMAGE_MODIFIER_SOURCES: Record<DamageType, DamageModifierSources> = {
  physical: {
    talentReduction: "physicalDamageReduction",
    talentBonus: "flatPhysicalDamage",
    gearBonus: "flatPhysicalDamage",
    gearResistance: "resistPhysical",
  },
  stun: { gearBonus: "flatStunDamage", gearResistance: "resistStun" },
  holy: {
    talentBonus: "flatHolyDamage",
    gearBonus: "flatHolyDamage",
    gearResistance: "resistHoly",
    talentHalfDamage: "receiveHalfHolyDamage",
  },
  bleed: { gearBonus: "flatBleedDamage", gearResistance: "resistBleed", talentHalfDamage: "receiveHalfBleedDamage" },
  burn: {
    talentBonus: "flatBurnDamage",
    gearBonus: "flatBurnDamage",
    gearResistance: "resistBurn",
    talentReduction: "burnDamageReduction",
    talentHalfDamage: "receiveHalfBurnDamage",
  },
  freeze: {
    talentBonus: "flatFreezeDamage",
    gearBonus: "flatFreezeDamage",
    gearResistance: "resistFreeze",
    talentReduction: "freezeDamageReduction",
    talentHalfDamage: "receiveHalfFreezeDamage",
  },
  nature: {
    talentBonus: "flatNatureDamage",
    gearBonus: "flatNatureDamage",
    gearResistance: "resistNature",
  },
  poison: {
    gearBonus: "flatPoisonDamage",
    gearResistance: "resistPoison",
    talentReduction: "poisonDamageReduction",
    talentHalfDamage: "receiveHalfPoisonDamage",
  },
};

function sources(damageType: string | undefined): DamageModifierSources | undefined {
  return damageType && Object.hasOwn(DAMAGE_MODIFIER_SOURCES, damageType)
    ? DAMAGE_MODIFIER_SOURCES[damageType as DamageType]
    : undefined;
}

export function flatDamageBonus(
  state: Pick<BattleSnapshot, "talentEffects" | "gearEffects">,
  type: DamageType,
): number {
  const source = DAMAGE_MODIFIER_SOURCES[type];
  return (
    state.gearEffects[source.gearBonus] + (source.talentBonus ? (state.talentEffects[source.talentBonus] ?? 0) : 0)
  );
}

export function flatDamageReduction(talents: TalentEffectManifest, type: string | undefined): number {
  const key = sources(type)?.talentReduction;
  return key ? (talents[key] ?? 0) : 0;
}

export function scaleReceivedPlayerDamage(
  damage: number,
  talentEffects: BattleSnapshot["talentEffects"],
  damageType: string | undefined,
): number {
  if (damage <= 0) return damage;
  const key = sources(damageType)?.talentHalfDamage;
  return key && talentEffects[key] ? halveRounded(damage) : damage;
}

/** These defenses remain available across all costs and repeats of a card. */
export function applyPersistentDamageReduction(
  state: Pick<BattleSnapshot, "talentEffects" | "gearEffects">,
  damage: number,
  type: string | undefined,
): number {
  const reduced = Math.max(0, damage - flatDamageReduction(state.talentEffects, type));
  return applyGearDamageResistance(reduced, type, state.gearEffects);
}

export function applyGearDamageResistance(
  damage: number,
  damageType: string | undefined,
  gear: GearEffectManifest,
): number {
  const key = sources(damageType)?.gearResistance;
  return applyPercentReduction(damage, key ? gear[key] : 0, PERCENT_DENOMINATOR);
}
