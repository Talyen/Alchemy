import {
  cardHasKeyword,
  isAttackEffect,
  DAMAGE_TYPES,
  visitBattleCardEffects,
  type BattleCard,
  type BattleCardEffect,
  type DamageType,
} from "@/lib/game-data";
import { isDeeplyFrozenData } from "@/lib/immutable-data";

export { cardHasKeyword };

export function countConsumedCards(exhausted: readonly BattleCard[]): number {
  let count = 0;
  for (const card of exhausted) if (card.consume) count++;
  return count;
}

interface EffectClassification {
  damageTypes: ReadonlySet<string>;
  playTarget: "player" | "enemy";
}

// Frozen effect trees can share classification; editable copies must be rechecked.
const EFFECT_CLASSIFICATION_CACHE = new WeakMap<readonly BattleCardEffect[], EffectClassification>();

// Returning true stops at the first matching type, just like visitBattleCardEffects.
function visitDamageTypes(effect: BattleCardEffect, visit: (type: DamageType) => boolean | void): boolean | void {
  if (!isAttackEffect(effect)) return;
  if (effect.kind === "cleanse-player-status-to-damage") return visit(effect.damageType);
  if (effect.kind === "damage" && effect.damageTypeIfTargetFrozen && visit(effect.damageTypeIfTargetFrozen))
    return true;
  if (effect.damageTypePool?.length) return effect.damageTypePool.some(visit);
  return effect.kind === "damage" ? visit(effect.damageType) : DAMAGE_TYPES.some(visit);
}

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

export function effectTarget(effect: BattleCardEffect): "player" | "enemy" | null {
  switch (effect.kind) {
    case "damage":
    case "random-damage":
    case "remove-enemy-armor":
    case "multiply-enemy-status":
    case "purge-enemy":
    case "halve-next-enemy-attack":
    case "weaken-next-hit":
    case "remove-enemy-block":
    case "preserve-enemy-poison":
    case "trap-enemy-attack":
    case "transfer-burn":
    case "cleanse-player-status-to-damage":
      return "enemy";
    case "player-status":
    case "heal":
    case "restore-mana":
    case "lose-mana":
    case "lose-max-mana":
    case "gain-max-mana":
    case "gain-gold":
    case "wish":
    case "summon-companion":
    case "companion-action":
    case "random-draw":
    case "lose-health":
    case "draw-cards":
    case "remove-harmful-status":
    case "remove-player-status":
    case "self-damage":
    case "next-hit-crit":
    case "next-hit-leech":
    case "play-next-card-twice":
    case "next-hit-poison":
    case "next-archery-free":
    case "dodge-next-attack":
    case "keep-block":
    case "prevent-stun-or-freeze":
    case "heal-from-cleansed-bleed":
    case "heal-after-damage":
    case "reserve-mana":
    case "draw-keyword-card":
    case "choose-discard-card":
      return "player";
    case "spend-card-resource":
      return null;
    case "chance":
    case "repeat-over-turns":
      return null;
  }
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
