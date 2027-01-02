import {
  cardHasKeyword,
  isAttackEffect,
  visitDamageTypes,
  visitBattleCardEffects,
  type BattleCard,
  type BattleCardEffect,
  type DamageType,
} from "@/lib/game-data";
import { isDeeplyFrozenData } from "@/lib/immutable-data";
import type { BattleSnapshot } from "./types/state-types";

export { cardHasKeyword };

export function countConsumedCards(exhausted: readonly BattleCard[]): number {
  let count = 0;
  for (const card of exhausted) if (card.consume) count++;
  return count;
}

const ELEMENTAL_REPEAT_TALENTS = [
  ["burn", "burnCardPlayTwiceChance"],
  ["freeze", "freezeCardPlayTwiceChance"],
  ["nature", "natureCardPlayTwiceChance"],
  ["poison", "poisonCardPlayTwiceChance"],
  ["stun", "stunCardPlayTwiceChance"],
  ["wish", "wishCardPlayTwiceChance"],
] as const;

/** Matching keyword talents add their chances into one roll, capped at 100%. */
export function elementalRepeatChance(state: Pick<BattleSnapshot, "talentEffects">, card: BattleCard): number {
  let chance = 0;
  for (const [keyword, talent] of ELEMENTAL_REPEAT_TALENTS) {
    if (state.talentEffects[talent] > 0 && cardHasKeyword(card, keyword)) chance += state.talentEffects[talent];
  }
  return Math.min(100, chance);
}

interface EffectClassification {
  damageTypes: ReadonlySet<string>;
  playTarget: "player" | "enemy";
}

// Frozen effect trees can share classification; editable copies must be rechecked.
const EFFECT_CLASSIFICATION_CACHE = new WeakMap<readonly BattleCardEffect[], EffectClassification>();

function classifyFrozenEffects(effects: readonly BattleCardEffect[]): EffectClassification | undefined {
  const cached = EFFECT_CLASSIFICATION_CACHE.get(effects);
  if (cached || !Object.isFrozen(effects)) return cached;
  const damageTypes = new Set<string>();
  const recordDamageType = (type: DamageType) => {
    damageTypes.add(type);
  };
  let playTarget: "player" | "enemy" | null = null;
  visitBattleCardEffects(effects, (effect) => {
    // Targeting uses the first concrete effect; damage queries include the
    // whole tree, even when later effects target the other side.
    playTarget ??= effectTarget(effect);
    visitDamageTypes(effect, recordDamageType);
  });
  const classification: EffectClassification = {
    damageTypes,
    playTarget: playTarget ?? "enemy",
  };
  if (isDeeplyFrozenData(effects)) EFFECT_CLASSIFICATION_CACHE.set(effects, classification);
  return classification;
}

export function hasDamageEffect(effects: readonly BattleCardEffect[]): boolean {
  const classification = classifyFrozenEffects(effects);
  return classification ? classification.damageTypes.size > 0 : visitBattleCardEffects(effects, isAttackEffect);
}

export function isAttackCard(card: Pick<BattleCard, "effects">): boolean {
  return hasDamageEffect(card.effects);
}

export function cardHasDamageType(card: BattleCard, damageType: string): boolean {
  const effects = card.effects;
  const classification = classifyFrozenEffects(effects);
  if (classification) return classification.damageTypes.has(damageType);
  const matches = (type: DamageType) => type === damageType;
  return visitBattleCardEffects(effects, (effect) => visitDamageTypes(effect, matches));
}

export function isNatureCard(card: BattleCard): boolean {
  return cardHasKeyword(card, "nature");
}

export function damageOnlyEffects(effects: readonly BattleCardEffect[]): BattleCardEffect[] {
  const damage: BattleCardEffect[] = [];
  for (const effect of effects) {
    if (isAttackEffect(effect)) damage.push(effect);
    else if (effect.kind === "chance") {
      const successEffects = damageOnlyEffects(effect.successEffects);
      const failureEffects = damageOnlyEffects(effect.failureEffects);
      if (successEffects.length || failureEffects.length) damage.push({ ...effect, successEffects, failureEffects });
    } else if (effect.kind === "repeat-over-turns") {
      const inner = damageOnlyEffects(effect.effects);
      if (inner.length) damage.push({ ...effect, effects: inner });
    }
  }
  return damage;
}

// A mixed-target card uses each effect's recipient and direct combat amount to choose where to fly.
const EFFECT_TARGETING = {
  chance: { target: null, amount: "utility" },
  "choose-discard-card": { target: "player", amount: null },
  "cleanse-player-status-to-damage": { target: "enemy", amount: "attack" },
  "companion-action": { target: "player", amount: "utility" },
  damage: { target: "enemy", amount: "attack" },
  "dodge-next-attack": { target: "player", amount: "utility" },
  "draw-cards": { target: "player", amount: "utility" },
  "draw-keyword-card": { target: "player", amount: null },
  "gain-gold": { target: "player", amount: "utility" },
  "gain-max-mana": { target: "player", amount: "utility" },
  "halve-next-enemy-attack": { target: "enemy", amount: "utility" },
  heal: { target: "player", amount: "utility" },
  "heal-after-damage": { target: "player", amount: null },
  "heal-from-cleansed-bleed": { target: "player", amount: "utility" },
  "keep-block": { target: "player", amount: null },
  "lose-health": { target: "player", amount: "utility" },
  "lose-mana": { target: "player", amount: "utility" },
  "lose-max-mana": { target: "player", amount: "utility" },
  "multiply-enemy-status": { target: "enemy", amount: "utility" },
  "next-archery-free": { target: "player", amount: "utility" },
  "next-hit-crit": { target: "player", amount: "utility" },
  "next-hit-leech": { target: "player", amount: "utility" },
  "next-hit-poison": { target: "player", amount: "utility" },
  "play-next-card-twice": { target: "player", amount: "utility" },
  "player-status": { target: "player", amount: "utility" },
  "preserve-enemy-poison": { target: "enemy", amount: null },
  "prevent-stun-or-freeze": { target: "player", amount: null },
  "purge-enemy": { target: "enemy", amount: null },
  "random-damage": { target: "enemy", amount: "attack" },
  "random-draw": { target: "player", amount: "utility" },
  "remove-enemy-armor": { target: "enemy", amount: "utility" },
  "remove-enemy-block": { target: "enemy", amount: "utility" },
  "remove-harmful-status": { target: "player", amount: "utility" },
  "remove-player-status": { target: "player", amount: "utility" },
  "repeat-over-turns": { target: null, amount: "utility" },
  "reserve-mana": { target: "player", amount: null },
  "restore-mana": { target: "player", amount: "utility" },
  "self-damage": { target: "player", amount: "utility" },
  "spend-card-resource": { target: null, amount: null },
  "summon-companion": { target: "player", amount: "utility" },
  "transfer-burn": { target: "enemy", amount: null },
  "trap-enemy-attack": { target: "enemy", amount: null },
  "weaken-next-hit": { target: "enemy", amount: "utility" },
  wish: { target: "player", amount: null },
} as const satisfies Record<
  BattleCardEffect["kind"],
  { target: "enemy" | "player" | null; amount: "attack" | "utility" | null }
>;

export function effectTarget(effect: BattleCardEffect): "player" | "enemy" | null {
  return EFFECT_TARGETING[effect.kind]?.target ?? null;
}

export function effectAnimationAmountKind(effect: BattleCardEffect): "attack" | "utility" | null {
  // Haste and Phoenix Feather encode duration or charges.
  if (effect.kind === "player-status" && (effect.status === "haste" || effect.status === "phoenixFeather")) return null;
  return EFFECT_TARGETING[effect.kind]?.amount ?? null;
}

export function getBattleCardPlayTarget(card: BattleCard): "player" | "enemy" {
  const effects = card.effects;
  const classification = classifyFrozenEffects(effects);
  if (classification) return classification.playTarget;
  let target: "player" | "enemy" | null = null;
  visitBattleCardEffects(effects, (effect) => {
    target = effectTarget(effect);
    return target !== null;
  });
  return target ?? "enemy";
}
