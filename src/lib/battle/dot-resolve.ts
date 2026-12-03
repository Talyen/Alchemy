import { isPlayerDefeated } from "./battle-outcome";
import { hasEncounterBenefit } from "./encounter-trait-state";
import type { BattleState, CombatTextEvent } from "./types";
import { damageEnemyHealth, type EnemyHitHealth } from "./health-state";
import { setEnemyStatus } from "./status-state";
import {
  decayHalvedStatus,
  decayPoisonStacks,
  getEnemyPoisonDecay,
  decayArmorAfterDamage,
  applyPoisonDamageArmorRider,
  getEnemyDamageMultiplier,
  getBurnBonusToBleedingMultiplier,
  getPoisonBonusAgainstBleeding,
  getPoisonDamageMultiplierAgainstBleeding,
  getBleedLowHealthDamageMultiplier,
} from "./status-helpers";
import { processEncounterTraitHealthThreshold } from "./encounter-trait-health-threshold";
import { payKillPayouts } from "./player-rewards";
import { resolveBleedGoldReward } from "./bonus-effects";
import { emitDamageText } from "./combat-text-events";
import { payPendingBleedLeech } from "./stun-leech-resolution";
import { applyBleedDamageDraw, applyBurnDamageDraw, applyElementalDamageManaRestore } from "./player-hit-core";
import { gearFrozenDamageMultiplier } from "./scaled-damage";
import { rollBattleChance } from "./chance-roll";
import { recordNaturalReactionTick } from "./elemental-reaction-state";

export type EnemyDotStatus = "burn" | "poison" | "bleed";

export interface EnemyDotPulse {
  status: EnemyDotStatus;
  finalDamage: number;
  nextStacks: number;
}

function pulseHealthDamage(pulses: readonly EnemyDotPulse[], index: number, health: number): number {
  let earlierDamage = 0;
  for (let i = 0; i < index; i++) earlierDamage += pulses[i]!.finalDamage;
  return Math.min(pulses[index]?.finalDamage ?? 0, Math.max(0, health - earlierDamage));
}

export function applyEnemyDotDamage(
  state: BattleState,
  pulses: readonly EnemyDotPulse[],
  combatTexts: CombatTextEvent[],
  applyRiders?: (state: BattleState, hit: EnemyHitHealth) => BattleState,
  onDamageDealt?: (healthDamage: number) => void,
): BattleState {
  let finalDamage = 0;
  let poisonPulse: EnemyDotPulse | undefined;
  let bleedIndex = -1;
  let damageBeforeBleed = 0;
  for (let index = 0; index < pulses.length; index++) {
    const pulse = pulses[index]!;
    if (bleedIndex < 0 && pulse.status === "bleed") {
      bleedIndex = index;
      damageBeforeBleed = finalDamage;
    }
    finalDamage += pulse.finalDamage;
    if (!poisonPulse && pulse.status === "poison") poisonPulse = pulse;
  }
  const hit = damageEnemyHealth(state, finalDamage);
  onDamageDealt?.(hit.healthDamage);
  const previousHealth = hit.previousHealth;
  const shredded = poisonPulse
    ? applyPoisonDamageArmorRider(hit.state, poisonPulse.finalDamage, combatTexts)
    : hit.state;
  let nextState = decayArmorAfterDamage(shredded, finalDamage, "enemy", combatTexts);
  // Commit the tick's consumed stacks before rewards can apply fresh statuses.
  for (const pulse of pulses) nextState = setEnemyStatus(nextState, pulse.status, pulse.nextStacks);

  // Each pulse is one event; earlier pulses can exhaust the target's Health.
  for (let index = 0; index < pulses.length; index++) {
    if (pulses[index]!.status !== "burn") continue;
    nextState = applyBurnDamageDraw(nextState, pulseHealthDamage(pulses, index, previousHealth), combatTexts);
    if (isPlayerDefeated(nextState)) return nextState;
  }

  const bleedHealthDamage =
    bleedIndex >= 0 ? Math.min(pulses[bleedIndex]!.finalDamage, Math.max(0, previousHealth - damageBeforeBleed)) : 0;
  if (bleedHealthDamage > 0) {
    nextState = applyBleedDamageDraw(nextState, bleedHealthDamage, combatTexts);
    if (isPlayerDefeated(nextState)) return nextState;
    nextState = resolveBleedGoldReward(nextState, bleedHealthDamage, combatTexts);
  }

  let earlierDamage = 0;
  for (const pulse of pulses) {
    nextState = applyElementalDamageManaRestore(
      nextState,
      pulse.status,
      Math.min(pulse.finalDamage, Math.max(0, previousHealth - earlierDamage)),
      combatTexts,
    );
    earlierDamage += pulse.finalDamage;
  }
  if (applyRiders) nextState = applyRiders(nextState, hit);
  nextState = processEncounterTraitHealthThreshold(previousHealth, nextState, combatTexts);
  return payKillPayouts(
    nextState,
    hit.enemyWasAlive,
    combatTexts,
    state.enemyStatuses,
    state.playerStatuses.forge >= 5,
  );
}

export function dealEnemyDotTick(
  state: BattleState,
  status: EnemyDotStatus,
  finalDamage: number,
  nextStacks: number,
  combatTexts: CombatTextEvent[],
  applyRiders?: (state: BattleState, hit: EnemyHitHealth) => BattleState,
): BattleState {
  return applyEnemyDotDamage(state, [{ status, finalDamage, nextStacks }], combatTexts, applyRiders);
}

export function tickEnemyBurn(state: BattleState, combatTexts: CombatTextEvent[], natural: boolean): BattleState {
  const burn = state.enemyStatuses.burn;
  if (burn <= 0) return state;

  const damage = projectEnemyDotDamage(state, "burn");
  emitDamageText(combatTexts, "enemy", "burn", damage, {
    periodic: true,
    ...(damage > state.enemyHealth ? { healthLost: state.enemyHealth } : {}),
  });
  const firstNaturalTick = natural && !state.flags.bankedEmberTickSpent;
  let remaining = burn;
  const preservesBurn =
    state.talentEffects.burnPreventDecayChance > 0 &&
    rollBattleChance(state.talentEffects.burnPreventDecayChance, state);
  if (!preservesBurn && !hasEncounterBenefit(state, "eternal-flame")) {
    remaining = decayHalvedStatus(burn);
    if (firstNaturalTick) remaining = Math.min(burn, remaining + state.gearEffects.firstBurnTickPreserve);
  }
  const ticked = firstNaturalTick ? { ...state, flags: { ...state.flags, bankedEmberTickSpent: true } } : state;
  return dealEnemyDotTick(
    ticked,
    "burn",
    damage,
    remaining,
    combatTexts,
    natural ? (next, hit) => recordNaturalReactionTick(next, "burn", hit.healthDamage) : undefined,
  );
}

export function projectEnemyDotDamage(
  state: Pick<
    BattleState,
    | "enemyStatuses"
    | "enemyCC"
    | "currentEnemy"
    | "talentEffects"
    | "gearEffects"
    | "encounterBenefits"
    | "exhausted"
    | "playerHealth"
    | "playerMaxHealth"
  >,
  status: EnemyDotStatus,
  mode: "next-tick" | "remaining-ticks" = "next-tick",
): number {
  const amount = state.enemyStatuses[status];
  if (amount <= 0) return 0;
  let finalDamage = 0;
  let stacks = amount;
  const poisoned = state.enemyStatuses.poison > 0;
  const needsBurnBleedBonus = status !== "poison";
  const bleedBonus = needsBurnBleedBonus
    ? (poisoned ? state.gearEffects.bleedTickBonusVsPoisoned : 0) +
      (state.enemyStatuses.burn > 0 ? state.gearEffects.bleedTickBonusVsBurning : 0)
    : 0;
  const burnBonus = needsBurnBleedBonus && poisoned ? state.gearEffects.burnTickBonusVsPoisoned : 0;
  let bonus = status === "poison" ? getPoisonBonusAgainstBleeding(state) : 0;
  if (status === "bleed") bonus = bleedBonus;
  if (status === "burn") bonus = burnBonus;
  if (status !== "poison" && state.gearEffects.sharedBurnBleedBonuses > 0) bonus = bleedBonus + burnBonus;
  const multiplier =
    getEnemyDamageMultiplier(state, status) *
    (status === "burn" ? getBurnBonusToBleedingMultiplier(state) : 1) *
    gearFrozenDamageMultiplier(state) *
    (status === "bleed" || (status === "burn" && state.gearEffects.sharedBurnBleedBonuses > 0)
      ? getBleedLowHealthDamageMultiplier(state)
      : 1) *
    (status === "bleed" && state.gearEffects.sharedBurnBleedBonuses > 0 ? getBurnBonusToBleedingMultiplier(state) : 1);
  // Natural ticks and detonations share the live multiplication order.
  // Remaining-tick projections freeze these inputs and round every tick.
  const poisonMultiplier = status === "poison" ? getPoisonDamageMultiplierAgainstBleeding(state) : 1;
  const poisonDecay = status === "poison" && mode === "remaining-ticks" ? getEnemyPoisonDecay(state) : undefined;
  while (stacks > 0) {
    finalDamage += Math.round((stacks + bonus) * multiplier * poisonMultiplier);
    if (mode === "next-tick") break;
    stacks =
      status === "poison"
        ? decayPoisonStacks(stacks, poisonDecay?.multiplier, poisonDecay?.reduction)
        : status === "burn" || (status === "bleed" && state.gearEffects.bleedDecaysByHalf > 0)
          ? decayHalvedStatus(stacks)
          : 0;
  }
  return finalDamage;
}

export function detonateEnemyStatuses(
  state: BattleState,
  statuses: ReadonlyArray<"bleed" | "poison" | "burn">,
  combatTexts: CombatTextEvent[],
  mode: "next-tick" | "remaining-ticks" = "next-tick",
  applyPoisonRiders?: (
    state: BattleState,
    damage: number,
    combatTexts: CombatTextEvent[],
    healthDamage: number,
  ) => BattleState,
  onDamageDealt?: (healthDamage: number) => void,
): BattleState {
  if (state.enemyHealth <= 0) return state;
  const pulses: EnemyDotPulse[] = [];
  let poisonIndex = -1;
  let bleedIndex = -1;
  for (const status of statuses) {
    const amount = state.enemyStatuses[status];
    if (amount <= 0) continue;
    const finalDamage = projectEnemyDotDamage(state, status, mode);
    if (status === "poison" && poisonIndex < 0) poisonIndex = pulses.length;
    if (status === "bleed" && bleedIndex < 0) bleedIndex = pulses.length;
    pulses.push({
      status,
      finalDamage,
      nextStacks: 0,
    });
  }
  if (pulses.length === 0) return state;

  const previousHealth = state.enemyHealth;
  let reported = false;
  const reportDamage = () => {
    reported = true;
    let earlierDamage = 0;
    for (const pulse of pulses) {
      if (pulse.finalDamage > 0) {
        const healthLost = Math.min(pulse.finalDamage, Math.max(0, previousHealth - earlierDamage));
        emitDamageText(combatTexts, "enemy", pulse.status, pulse.finalDamage, {
          detonation: true,
          ...(healthLost !== pulse.finalDamage ? { healthLost } : {}),
        });
      }
      earlierDamage += pulse.finalDamage;
    }
  };
  const result = applyEnemyDotDamage(
    state,
    pulses,
    combatTexts,
    (nextState) => {
      reportDamage();
      if (poisonIndex >= 0 && applyPoisonRiders) {
        // Attribute overkill in pulse order so Poison cannot Leech Health already lost to Bleed.
        const healthDamage = pulseHealthDamage(pulses, poisonIndex, previousHealth);
        nextState = applyPoisonRiders(nextState, pulses[poisonIndex]!.finalDamage, combatTexts, healthDamage);
      }
      if (bleedIndex < 0) return nextState;
      return payPendingBleedLeech(
        previousHealth,
        nextState,
        combatTexts,
        state.enemyStatuses.poison > 0 || state.enemyStatuses.bleed > 0,
        pulseHealthDamage(pulses, bleedIndex, previousHealth),
      );
    },
    onDamageDealt,
  );
  // A fatal nested draw skips riders, but the already-landed pulses still need feedback.
  if (!reported) reportDamage();
  return result;
}
