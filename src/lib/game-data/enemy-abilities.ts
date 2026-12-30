import { effectsCard } from "./cards/card-builders";
import { cardById } from "./cards/library/cards";
import { isDeeplyFrozenData } from "@/lib/immutable-data";
import type { BattleCard, BattleCardEffect, BestiaryEntry } from "./types";

type DamageEffect = Extract<BattleCardEffect, { kind: "damage" }>;
type DamageEffectField = keyof DamageEffect;

// Exhaustive triage of every hero `damage` field for enemy abilities.
// Adding a field to hero `damage` forces an explicit true/false decision here,
// keeping both the runtime allowlist and EnemyAbilityDamageEffect in sync.
const ENEMY_DAMAGE_FIELD_TRIAGE = {
  kind: true,
  damageType: true,
  damageTypePool: true,
  amount: true,
  lifesteal: true,
  doubleIfEnemyBleeding: true,
  bonusIfTargetBleeding: true,
  equalToBlock: true,
  equalToBlockPercent: true,
  spendBlock: true,
  forgeBonusPercent: true,
  ignoreArmor: true,
  ignoreBlock: true,
  damageTypeIfTargetFrozen: true,
  amountIfTargetFrozen: true,
  equalToArmor: false,
  thornsBonusPercent: false,
  doubleIfEnemyBurning: false,
  reduceNextHitOnContact: false,
  goldOnKill: false,
  damageFromThornsPaid: false,
  tripleIfEnemyNotBurning: false,
  detonateAllBurn: false,
  detonateAllBleed: false,
} as const satisfies Record<DamageEffectField, boolean>;

type EnemyDamageField = {
  [K in DamageEffectField]: (typeof ENEMY_DAMAGE_FIELD_TRIAGE)[K] extends true ? K : never;
}[DamageEffectField];

const ENEMY_DAMAGE_FIELDS: readonly EnemyDamageField[] = (
  Object.keys(ENEMY_DAMAGE_FIELD_TRIAGE) as DamageEffectField[]
).filter((field): field is EnemyDamageField => ENEMY_DAMAGE_FIELD_TRIAGE[field]);
const PLAYER_STATUS_FIELDS = ["kind", "status", "amount"];
const AMOUNT_FIELDS = ["kind", "amount"];
const REMOVE_ARMOR_FIELDS = ["kind", "amount", "removeAll", "halve"];
const MULTIPLY_STATUS_FIELDS = ["kind", "status", "factor"];
const ENEMY_PLAYER_STATUSES = ["block", "armor", "forge", "thorns"];

export type EnemyAbilityDamageEffect = Pick<DamageEffect, EnemyDamageField>;

export type EnemyAbilityEffect =
  | EnemyAbilityDamageEffect
  | { kind: "player-status"; status: "block" | "armor" | "forge" | "thorns"; amount: number }
  | Extract<BattleCardEffect, { kind: "heal" | "remove-enemy-armor" }>
  | { kind: "multiply-enemy-status"; status: "freeze"; factor: number }
  | {
      kind: "chance";
      probability: number;
      successEffects: EnemyAbilityEffect[];
      failureEffects: EnemyAbilityEffect[];
    };

export type EnemyAbilityCard = Omit<BattleCard, "effects"> & { effects: EnemyAbilityEffect[] };

function hasOnlyFields(effect: BattleCardEffect, fields: readonly string[]): boolean {
  return Object.keys(effect).every((field) => fields.includes(field));
}

function supportsEnemyLeaf(effect: BattleCardEffect): boolean {
  if (effect.kind === "damage") return hasOnlyFields(effect, ENEMY_DAMAGE_FIELDS);
  if (effect.kind === "player-status")
    return ENEMY_PLAYER_STATUSES.includes(effect.status) && hasOnlyFields(effect, PLAYER_STATUS_FIELDS);
  if (effect.kind === "heal") return hasOnlyFields(effect, AMOUNT_FIELDS);
  if (effect.kind === "remove-enemy-armor") return hasOnlyFields(effect, REMOVE_ARMOR_FIELDS);
  if (effect.kind === "multiply-enemy-status")
    return effect.status === "freeze" && hasOnlyFields(effect, MULTIPLY_STATUS_FIELDS);
  return false;
}

interface EnemyEffectAnalysis {
  unsupported: BattleCardEffect | undefined;
  dealsDamage: boolean;
}

// Cache fully frozen effect trees, including nested branches, by their identity.
const effectAnalysis = new WeakMap<readonly BattleCardEffect[], EnemyEffectAnalysis>();

function analyzeEffects(effects: readonly BattleCardEffect[]): EnemyEffectAnalysis {
  const cached = effectAnalysis.get(effects);
  if (cached) return cached;
  const result: EnemyEffectAnalysis = { unsupported: undefined, dealsDamage: false };
  for (const effect of effects) {
    if (effect.kind === "chance") {
      const success = analyzeEffects(effect.successEffects);
      const failure = analyzeEffects(effect.failureEffects);
      result.unsupported ??= success.unsupported ?? failure.unsupported;
      result.dealsDamage ||= success.dealsDamage || failure.dealsDamage;
    } else {
      if (!supportsEnemyLeaf(effect)) result.unsupported ??= effect;
      result.dealsDamage ||= effect.kind === "damage";
    }
    if (result.unsupported && result.dealsDamage) break;
  }
  if (isDeeplyFrozenData(effects)) effectAnalysis.set(effects, result);
  return result;
}

export function isEnemyAbilityCard(card: BattleCard): card is EnemyAbilityCard {
  return (
    !card.excludeFromOfferPool && !card.consume && card.effects.length > 0 && !analyzeEffects(card.effects).unsupported
  );
}

/** Enemies keep their own rule where the hero card scales with a resource they do not build. */
const enemyCardVersions: Readonly<Record<string, BattleCard>> = Object.fromEntries(
  [
    effectsCard("thorn-whip", [
      { kind: "damage", damageType: "nature", amount: 3 },
      { kind: "player-status", status: "thorns", amount: 1 },
    ]),
  ].map((card) => [card.id, card]),
);

export function findEnemyAbilityCard(id: string): EnemyAbilityCard | undefined {
  if (!Object.hasOwn(cardById, id)) return undefined;
  const card = enemyCardVersions[id] ?? cardById[id];
  return card && isEnemyAbilityCard(card) ? card : undefined;
}

export function getEnemyAbilityCard(id: string): EnemyAbilityCard {
  const card = findEnemyAbilityCard(id);
  if (!card) {
    const raw = Object.hasOwn(cardById, id) ? cardById[id] : undefined;
    throw new Error(`Unsupported enemy ability: ${id} (${describeEnemyAbilityProblem(raw)})`);
  }
  return card;
}

function describeEnemyAbilityProblem(card: BattleCard | undefined): string {
  if (!card || typeof card !== "object" || !Array.isArray(card.effects)) return "unknown card id";
  if (card.excludeFromOfferPool) return "card is outside the hero offer pool";
  if (card.consume) return "consume cards cannot be enemy abilities";
  if (card.effects.length === 0) return "no effects";
  const bad = analyzeEffects(card.effects).unsupported;
  return bad
    ? `unsupported effect ${bad.kind} with fields [${Object.keys(bad).sort().join(",")}]`
    : "failed validation for unknown reason";
}

export function getEnemyAbilities(enemy: Pick<BestiaryEntry, "abilityIds">): EnemyAbilityCard[] {
  return enemy.abilityIds.map(getEnemyAbilityCard);
}

export function enemyAbilityDealsDamage(card: Pick<BattleCard, "effects">): boolean {
  return analyzeEffects(card.effects).dealsDamage;
}
