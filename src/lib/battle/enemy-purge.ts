import { beneficialEnemyStatusIds } from "@/lib/game-data";
import { applyBlockReward } from "./status-player";
import { resolveFollowUpHit } from "./follow-up-hit-resolution";
import type { BattleSnapshot, BattleState, CombatTextEvent } from "./types";
import { setEnemyStatus } from "./status-state";
import { rollBattleChance } from "./chance-roll";
import { getBattleOutcome } from "./battle-outcome";

export function applyTurnStartPurge(state: BattleState, combatTexts: CombatTextEvent[]): BattleState {
  if (getBattleOutcome(state) !== null || !rollBattleChance(state.gearEffects.turnStartPurgeChance, state))
    return state;
  return applyEnemyPurge(state, 1, combatTexts);
}

export function applyEnemyPurge(state: BattleState, count: number, combatTexts: CombatTextEvent[]): BattleState {
  const purged = purgeEnemyBenefits(state, count, combatTexts);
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

export function nextEnemyPurgeTarget(state: BattleSnapshot) {
  if (state.enemyHealth <= 0) return undefined;
  const mitigation = state.enemyMitigation;
  if (mitigation.armor > 0) return "armor";
  if (mitigation.block > 0) return "block";
  if (mitigation.forge > 0) return "forge";
  return beneficialEnemyStatusIds.find((candidate) => state.enemyStatuses[candidate] > 0);
}

function purgeEnemyBenefits(
  state: BattleState,
  count: number,
  combatTexts: CombatTextEvent[],
): { state: BattleState; removed: number } {
  let nextState = state;
  let removed = 0;
  while (removed < count) {
    const purged = nextEnemyPurgeTarget(nextState);
    if (!purged) break;
    nextState =
      purged === "armor" || purged === "block" || purged === "forge"
        ? { ...nextState, enemyMitigation: { ...nextState.enemyMitigation, [purged]: 0 } }
        : setEnemyStatus(nextState, purged, 0);
    if (purged === "thorns") {
      nextState = { ...nextState, flags: { ...nextState.flags, legacyEnemyThornsReady: false } };
    }
    combatTexts.push({ target: "enemy", kind: "notice", stat: purged, text: "Purged", signal: "purge" });
    removed += 1;
  }
  return { state: nextState, removed };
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
