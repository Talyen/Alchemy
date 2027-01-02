import { beneficialEnemyStatusIds } from "@/lib/game-data";
import { applyBlockReward } from "./status-player";
import { resolveFollowUpHit } from "./follow-up-hit-resolution";
import type { BattleSnapshot, BattleState, CombatTextEvent } from "./types";
import { setEnemyStatus } from "./status-state";
import { rollBattleChance } from "./chance-roll";
import { getBattleOutcome } from "./battle-outcome";

export function applyTurnStartPurge(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  const chance = state.gearEffects.turnStartPurgeChance;
  if (
    chance <= 0 ||
    getBattleOutcome(state) !== null ||
    !getEnemyPurgeTargets(state, 1).length ||
    !rollBattleChance(chance, state)
  )
    return state;
  return applyEnemyPurge(state, 1, combatTexts);
}

export function applyEnemyPurge(
  state: BattleState,
  count: number,
  combatTexts: CombatTextEvent[],
  feedback?: CombatTextEvent["feedback"],
): BattleState {
  const purged = purgeEnemyBenefits(state, count, combatTexts, feedback);
  return applyPurgeGearRewards(purged.state, purged.removed, combatTexts);
}

export function applyWardbreakerPurge(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (state.gearEffects.attackPurgeOncePerTurn <= 0 || state.uniqueGear.wardbreakerPurgeUsed || state.enemyHealth <= 0)
    return state;
  const purged = purgeEnemyBenefits(state, 1, combatTexts);
  if (purged.removed === 0) return state;
  const marked = { ...purged.state, uniqueGear: { ...purged.state.uniqueGear, wardbreakerPurgeUsed: true } };
  return applyPurgeGearRewards(marked, purged.removed, combatTexts);
}

const purgeOrder = ["armor", "block", "forge", ...beneficialEnemyStatusIds] as const;

export function getEnemyPurgeTargets(state: BattleSnapshot, count: number) {
  if (state.enemyHealth <= 0 || count <= 0) return [];
  return purgeOrder
    .filter((target) =>
      target === "armor" || target === "block" || target === "forge"
        ? state.enemyMitigation[target] > 0
        : state.enemyStatuses[target] > 0,
    )
    .slice(0, count);
}

function purgeEnemyBenefits(
  state: BattleState,
  count: number,
  combatTexts: CombatTextEvent[],
  feedback?: CombatTextEvent["feedback"],
): { state: BattleState; removed: number } {
  let nextState = state;
  const targets = getEnemyPurgeTargets(state, count);
  for (const purged of targets) {
    nextState =
      purged === "armor" || purged === "block" || purged === "forge"
        ? { ...nextState, enemyMitigation: { ...nextState.enemyMitigation, [purged]: 0 } }
        : setEnemyStatus(nextState, purged, 0);
    if (purged === "thorns") {
      nextState = { ...nextState, flags: { ...nextState.flags, legacyEnemyThornsReady: false } };
    }
    combatTexts.push({
      target: "enemy",
      kind: "notice",
      stat: purged,
      text: "Purged",
      signal: "purge",
      ...(feedback ? { feedback } : {}),
    });
  }
  return { state: nextState, removed: targets.length };
}

function applyPurgeGearRewards(state: BattleState, removed: number, combatTexts: CombatTextEvent[]): BattleState {
  if (removed <= 0) return state;
  const blocked =
    state.gearEffects.blockOnPurge > 0 ? applyBlockReward(state, state.gearEffects.blockOnPurge, combatTexts) : state;
  return blocked.enemyHealth > 0 && blocked.gearEffects.holyOnPurge > 0
    ? resolveFollowUpHit(
        blocked,
        { source: "player-follow-up", damageType: "holy", amount: blocked.gearEffects.holyOnPurge },
        combatTexts,
      )
    : blocked;
}
