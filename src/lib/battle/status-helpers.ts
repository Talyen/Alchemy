import { hasEncounterBenefit } from "./encounter-trait-state";
import { countConsumedCards } from "./card-classification";
import {
  BATTLE_CONFIG,
  CORROSIVE_POISON_THRESHOLD,
  AETHERWARD_MANA_REDUCTION_PERCENT,
  ELEMENTAL_WARD_ARMOR_PERCENT,
  HALF_DIVISOR,
  LABYRINTH_HALF_DAMAGE_WARDS,
  LABYRINTH_MODIFIER_CONFIG,
  MIN_ARMOR_AMOUNT,
  PERCENT_DENOMINATOR,
  POISON_DECAY_PERCENT,
  STATUS_DECAY_THRESHOLD,
  TRAIT_DAMAGE_RULES,
  TRAIT_DAMAGE_WEAKNESS_MULTIPLIER,
} from "../game-constants";
import { addPlayerStatusWithCombatText } from "./player-rewards";
import { emitDamageText } from "./combat-text-events";
import type { BattleState, CombatTextEvent } from "./types";
import { applyPlayerCombatDamage, mitigatePlayerCombatDamage, playerHealthLostToDamage } from "./health-state";
import { isPlayerDefeated } from "./battle-outcome";
import { decayEnemyArmor, reduceEnemyArmor } from "./enemy-mitigation-state";
import { getEnemyTraitSet } from "./encounter-trait-state";
import { scaleReceivedPlayerDamage } from "./damage-modifiers";
import { setPlayerStatus } from "./status-state";
import type { EnemyStatusDamageId } from "@/lib/game-data";
import { halveRounded } from "./amount-helpers";
import { processContagion } from "./enemy-healing";

export function decayHalvedStatus(value: number) {
  if (value <= STATUS_DECAY_THRESHOLD) return 0;
  return halveRounded(value);
}

export function keepsBlockBetweenTurns(state: Pick<BattleState, "flags" | "encounterBenefits" | "gearEffects">) {
  return (
    state.flags.keepBlock || hasEncounterBenefit(state, "unbroken") || state.gearEffects.dodgeSpendsPreservedBlock > 0
  );
}

export function retainedPlayerBlock(
  state: Pick<BattleState, "playerStatuses" | "flags" | "encounterBenefits" | "gearEffects" | "mana" | "maxMana">,
  manaAtTurnEnd = state.mana,
  maxManaAtTurnEnd = state.maxMana,
) {
  const block = state.playerStatuses.block;
  if (keepsBlockBetweenTurns(state)) return block;
  const fullManaRetention = state.gearEffects.fullManaBlockRetentionPercent;
  const endedAtFullMana = maxManaAtTurnEnd > 0 && manaAtTurnEnd >= maxManaAtTurnEnd;
  const protectedBlock = Math.min(block, manaAtTurnEnd * state.gearEffects.blockProtectedPerUnspentMana);
  const ordinaryBlock = protectedBlock + decayHalvedStatus(block - protectedBlock);
  return fullManaRetention > 0 && endedAtFullMana
    ? Math.max(ordinaryBlock, Math.round((block * fullManaRetention) / PERCENT_DENOMINATOR))
    : ordinaryBlock;
}

export function poisonStacksLostToDecay(
  state: Pick<
    BattleState,
    "enemyCC" | "talentEffects" | "enemyStatuses" | "encounterBenefits" | "gearEffects" | "exhausted"
  >,
) {
  if (state.enemyCC.freezeSkipTurns > 0 && state.talentEffects.freezePreventsPoisonDecay) return 0;
  const stacks = state.enemyStatuses.poison;
  const decay = getEnemyPoisonDecay(state);
  return stacks - decayPoisonStacks(stacks, decay.multiplier, decay.reduction);
}

export function decayPoisonStacks(stacks: number, decayMultiplier = 1, decayReduction = 0): number {
  if (stacks <= 0) return 0;
  const decay = Math.round((stacks * POISON_DECAY_PERCENT * decayMultiplier) / PERCENT_DENOMINATOR);
  return Math.max(0, stacks - Math.max(1, decay - decayReduction));
}

export function getEnemyPoisonDecay(state: Pick<BattleState, "encounterBenefits" | "exhausted" | "gearEffects">) {
  const reductionPerCard = state.gearEffects.poisonDecayReductionPerConsumed;
  return {
    multiplier: hasEncounterBenefit(state, "venomous") ? LABYRINTH_MODIFIER_CONFIG.half : 1,
    reduction: reductionPerCard > 0 ? countConsumedCards(state.exhausted) * reductionPerCard : 0,
  };
}

export function getBurnBonusToBleedingMultiplier(state: Pick<BattleState, "enemyStatuses" | "gearEffects">): number {
  if (state.enemyStatuses.bleed <= 0 || state.gearEffects.burnDamageBonusToBleedingPercent <= 0) return 1;
  return 1 + state.gearEffects.burnDamageBonusToBleedingPercent / PERCENT_DENOMINATOR;
}

export function getPoisonBonusAgainstBleeding(state: Pick<BattleState, "enemyStatuses" | "gearEffects">): number {
  return state.enemyStatuses.bleed > 0 ? state.gearEffects.poisonBonusVsBleeding : 0;
}

export function getPoisonDamageMultiplierAgainstBleeding(
  state: Pick<BattleState, "enemyStatuses" | "talentEffects">,
): number {
  return state.enemyStatuses.bleed > 0
    ? 1 + state.talentEffects.bleedPoisonDamageTakenPercent / PERCENT_DENOMINATOR
    : 1;
}

const enemyTraitDamageMultipliers = new WeakMap<ReadonlySet<string>, ReadonlyMap<string, number>>();

export function getEnemyTraitDamageMultiplier(state: Pick<BattleState, "currentEnemy">, damageType: string): number {
  const traits = getEnemyTraitSet(state);
  let multipliers = enemyTraitDamageMultipliers.get(traits);
  if (!multipliers) {
    const resolved = new Map<string, number>();
    // Preserve authored multiplication order; wards apply once after all native traits.
    for (const rule of TRAIT_DAMAGE_RULES) {
      if (traits.has(rule.traitId))
        resolved.set(rule.damageType, (resolved.get(rule.damageType) ?? 1) * rule.multiplier);
    }
    let wardedTypes: Set<string> | undefined;
    for (const rule of LABYRINTH_HALF_DAMAGE_WARDS) {
      if (!traits.has(rule.traitId) || wardedTypes?.has(rule.damageType)) continue;
      (wardedTypes ??= new Set()).add(rule.damageType);
      resolved.set(rule.damageType, (resolved.get(rule.damageType) ?? 1) * LABYRINTH_MODIFIER_CONFIG.half);
    }
    multipliers = resolved;
    enemyTraitDamageMultipliers.set(traits, multipliers);
  }
  return multipliers.get(damageType) ?? 1;
}

export function getEnemyDamageMultiplier(
  state: Pick<BattleState, "currentEnemy" | "enemyCC" | "talentEffects">,
  damageType: string,
  includeEnemyTraits = true,
): number {
  let multiplier = includeEnemyTraits ? getEnemyTraitDamageMultiplier(state, damageType) : 1;
  if (state.enemyCC.stunSkipTurns > 0 && state.talentEffects.stunDoubleDamage)
    multiplier *= TRAIT_DAMAGE_WEAKNESS_MULTIPLIER;
  return multiplier;
}

export function getEnemyDamageVulnerabilityBonus(
  state: Pick<BattleState, "enemyCC" | "enemyStatuses" | "talentEffects">,
): number {
  return (
    (state.enemyCC.freezeSkipTurns > 0 ? state.talentEffects.freezeDamageBonusVsFrozen : 0) +
    (state.enemyStatuses.poison >= CORROSIVE_POISON_THRESHOLD ? state.talentEffects.poisonDamageBonusVsPoisoned : 0)
  );
}

export function getBleedLowHealthDamageMultiplier(
  state: Pick<BattleState, "playerHealth" | "playerMaxHealth" | "talentEffects">,
): number {
  return state.playerHealth * HALF_DIVISOR < state.playerMaxHealth
    ? Math.max(1, state.talentEffects.bleedDesperateMultiplier)
    : 1;
}

export function reduceDamageByMana(
  state: Pick<BattleState, "mana" | "maxMana" | "gearEffects">,
  amount: number,
): number {
  const fullCrystals =
    state.gearEffects.damageReductionPerMana > 0 ? Math.max(0, Math.min(state.mana, state.maxMana)) : 0;
  const reduction = Math.round((fullCrystals * AETHERWARD_MANA_REDUCTION_PERCENT) / PERCENT_DENOMINATOR);
  return Math.max(0, amount - reduction);
}

/** Status ticks and typed self-damage share mitigation; Health costs bypass it. */
export function mitigatePlayerStatusDamage(
  state: BattleState,
  damage: number,
  status: EnemyStatusDamageId,
  options?: { ongoing?: boolean },
): number {
  const scaled = scaleReceivedPlayerDamage(reduceDamageByMana(state, damage), state.talentEffects, status);
  const resisted = mitigatePlayerCombatDamage(state, scaled, status);
  const heartglassArmor =
    options?.ongoing && state.gearEffects.statusArmorAtFullHealth > 0 && state.playerHealth === state.playerMaxHealth
      ? halveRounded(state.playerStatuses.armor)
      : 0;
  return Math.max(0, resisted - Math.max(heartglassArmor, elementalArmorAmount(state, status)));
}

export function dealSelfDamage(
  state: BattleState,
  amount: number,
  statLabel: EnemyStatusDamageId | "health",
  combatTexts: CombatTextEvent[],
): { state: BattleState; healthLost: number; healthAfterDamage: number } {
  const healthCost = statLabel === "health";
  const resolvedDamage = healthCost ? amount : mitigatePlayerStatusDamage(state, amount, statLabel);
  const postDamage = applyPlayerCombatDamage(
    state,
    resolvedDamage,
    "self",
    statLabel,
    { ignoreMitigation: true },
    combatTexts,
  );
  const healthLost = playerHealthLostToDamage(state, postDamage);
  if (healthLost > 0) {
    emitDamageText(combatTexts, "player", statLabel, healthLost, { impact: false });
  }
  return {
    state: healthCost
      ? postDamage
      : processContagion(
          decayArmorAfterDamage(postDamage, resolvedDamage, "player", combatTexts),
          statLabel,
          amount,
          combatTexts,
        ),
    healthLost,
    healthAfterDamage: postDamage.playerHealth,
  };
}

export function applyPoisonDamageArmorRider(
  state: BattleState,
  damage: number,
  combatTexts?: CombatTextEvent[],
): BattleState {
  if (damage <= 0 || !state.talentEffects.poisonStripArmorByDamage) return state;
  const nextState = reduceEnemyArmor(state, damage);
  const removed = state.enemyMitigation.armor - nextState.enemyMitigation.armor;
  if (removed > 0 && combatTexts) {
    emitDamageText(combatTexts, "enemy", "armor", removed, { impact: false });
  }
  return nextState;
}

export type ArmorDecayTarget = "player" | "enemy";

export function elementalArmorAmount(state: BattleState, damageType: string): number {
  if (damageType === "bleed" && state.talentEffects.armorMitigatesBleed) return state.playerStatuses.armor;
  if (
    state.talentEffects.armorMitigatesBurn &&
    (damageType === "burn" || damageType === "freeze" || damageType === "nature")
  )
    return Math.round((state.playerStatuses.armor * ELEMENTAL_WARD_ARMOR_PERCENT) / PERCENT_DENOMINATOR);
  return 0;
}

export function removePlayerArmor(
  state: BattleState,
  amount: number,
  combatTexts?: CombatTextEvent[],
  onArmorLost?: (amount: number) => void,
): BattleState {
  if (amount <= 0 || state.playerStatuses.armor <= 0) return state;
  const nextState = setPlayerStatus(state, "armor", Math.max(0, state.playerStatuses.armor - amount));
  onArmorLost?.(state.playerStatuses.armor - nextState.playerStatuses.armor);
  if (
    nextState.playerStatuses.armor === 0 &&
    nextState.talentEffects.armorBreakBlock > 0 &&
    !isPlayerDefeated(nextState)
  ) {
    return addPlayerStatusWithCombatText(nextState, "block", nextState.talentEffects.armorBreakBlock, combatTexts);
  }
  return nextState;
}

function decayPlayerArmor(
  state: BattleState,
  combatTexts?: CombatTextEvent[],
  onArmorLost?: (amount: number) => void,
): BattleState {
  if (state.playerStatuses.armor <= MIN_ARMOR_AMOUNT || hasEncounterBenefit(state, "ironclad")) {
    return state;
  }

  return removePlayerArmor(state, BATTLE_CONFIG.ARMOR_DECAY_AMOUNT, combatTexts, onArmorLost);
}

export function decayArmorAfterDamage(
  state: BattleState,
  damage: number,
  target: ArmorDecayTarget,
  combatTexts?: CombatTextEvent[],
  onArmorLost?: (amount: number) => void,
): BattleState {
  if (damage <= 0) return state;

  if (target === "enemy") {
    return decayEnemyArmor(state);
  }
  return decayPlayerArmor(state, combatTexts, onArmorLost);
}
