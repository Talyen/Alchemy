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

type ResolvedDotPulse = EnemyDotPulse & { healthDamage: number };

function attributePulseDamage(pulses: readonly EnemyDotPulse[], enemyHealth: number): ResolvedDotPulse[] {
  // Earlier pulses can exhaust the target's Health before later pulses land.
  let remainingHealth = enemyHealth;
  return pulses.map((pulse) => {
    const healthDamage = Math.min(pulse.finalDamage, Math.max(0, remainingHealth));
    remainingHealth -= healthDamage;
    return { ...pulse, healthDamage };
  });
}

export function applyEnemyDotDamage(
  state: BattleState,
  pulses: readonly EnemyDotPulse[],
  combatTexts: CombatTextEvent[],
  applyRiders?: (state: BattleState, hit: EnemyHitHealth) => BattleState,
  onDamageDealt?: (healthDamage: number) => void,
): BattleState {
  return applyResolvedDotDamage(
    state,
    attributePulseDamage(pulses, state.enemyHealth),
    combatTexts,
    applyRiders,
    onDamageDealt,
  );
}

function applyResolvedDotDamage(
  state: BattleState,
  pulses: readonly ResolvedDotPulse[],
  combatTexts: CombatTextEvent[],
  applyRiders?: (state: BattleState, hit: EnemyHitHealth) => BattleState,
  onDamageDealt?: (healthDamage: number) => void,
): BattleState {
  const finalDamage = pulses.reduce((total, pulse) => total + pulse.finalDamage, 0);
  const poisonPulse = pulses.find((pulse) => pulse.status === "poison");
  const hit = damageEnemyHealth(state, finalDamage);
  onDamageDealt?.(hit.healthDamage);
  const previousHealth = hit.previousHealth;
  const shredded = poisonPulse
    ? applyPoisonDamageArmorRider(hit.state, poisonPulse.finalDamage, combatTexts)
    : hit.state;
  let nextState = decayArmorAfterDamage(shredded, finalDamage, "enemy", combatTexts);
  // Commit the tick's consumed stacks before rewards can apply fresh statuses.
  for (const pulse of pulses) nextState = setEnemyStatus(nextState, pulse.status, pulse.nextStacks);

  for (const pulse of pulses) {
    if (pulse.status !== "burn") continue;
    nextState = applyBurnDamageDraw(nextState, pulse.healthDamage, combatTexts);
    if (isPlayerDefeated(nextState)) return nextState;
  }

  const bleedHealthDamage = pulses.find((pulse) => pulse.status === "bleed")?.healthDamage ?? 0;
  if (bleedHealthDamage > 0) {
    nextState = applyBleedDamageDraw(nextState, bleedHealthDamage, combatTexts);
    if (isPlayerDefeated(nextState)) return nextState;
    nextState = resolveBleedGoldReward(nextState, bleedHealthDamage, combatTexts);
  }

  for (const pulse of pulses) {
    nextState = applyElementalDamageManaRestore(nextState, pulse.status, pulse.healthDamage, combatTexts);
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
  statuses: readonly EnemyDotStatus[],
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
  for (const status of statuses) {
    const amount = state.enemyStatuses[status];
    if (amount <= 0) continue;
    const finalDamage = projectEnemyDotDamage(state, status, mode);
    pulses.push({
      status,
      finalDamage,
      nextStacks: 0,
    });
  }
  if (pulses.length === 0) return state;

  const resolved = attributePulseDamage(pulses, state.enemyHealth);
  let reported = false;
  const reportDamage = () => {
    reported = true;
    for (const { status, finalDamage, healthDamage } of resolved) {
      if (finalDamage > 0) {
        emitDamageText(combatTexts, "enemy", status, finalDamage, {
          detonation: true,
          ...(healthDamage !== finalDamage ? { healthLost: healthDamage } : {}),
        });
      }
    }
  };
  const result = applyResolvedDotDamage(
    state,
    resolved,
    combatTexts,
    (nextState) => {
      reportDamage();
      const poison = resolved.find((pulse) => pulse.status === "poison");
      if (poison && applyPoisonRiders) {
        nextState = applyPoisonRiders(nextState, poison.finalDamage, combatTexts, poison.healthDamage);
      }
      const bleed = resolved.find((pulse) => pulse.status === "bleed");
      return bleed ? payPendingBleedLeech(nextState, bleed.healthDamage, combatTexts) : nextState;
    },
    onDamageDealt,
  );
  // A fatal nested draw skips riders, but the already-landed pulses still need feedback.
  if (!reported) reportDamage();
  return result;
}
