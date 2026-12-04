import { cardHealingAmount, createCardUtilityHandlers } from "../card-utility-resolution";
import { applyArmorReward, applyCardHealing, applyPlayerStatusEffect, checkHealthThresholds } from "../status-player";
import {
  applyHealingWithCombatText,
  applyManaGainRewards,
  gainManaWithCombatText,
  addGoldWithCombatText,
  applyBlockReward,
  applyCleanseHeals,
  removeHarmfulPlayerStatuses,
} from "../player-rewards";
import { addEnemyStatus, setPlayerStatus } from "../status-state";
import { dealSelfDamage } from "../status-helpers";
import { getBattleOutcome } from "../battle-outcome";
import { resolveFollowUpHit } from "../follow-up-hit-resolution";
import { emitMultiplyText, emitNoticeText } from "../combat-text-events";
import { getBattleRng, pickRandom } from "@/lib/rng";

export const UTILITY_HANDLERS = createCardUtilityHandlers({
  healingAmount: cardHealingAmount,
  heal: (state, amount, texts, cardHealing, feedback) =>
    cardHealing
      ? applyCardHealing(state, amount, texts, { feedback })
      : applyHealingWithCombatText(state, amount, texts, { feedback }),
  mana: (state, amount, texts, allowOverflow, feedback) =>
    gainManaWithCombatText(state, amount, texts, { allowOverflow, feedback }),
  manaGainRewards: applyManaGainRewards,
  healthCost: (state, amount, texts, fromCard) => {
    const cost = dealSelfDamage(state, amount, "health", texts);
    const next = checkHealthThresholds(state.playerHealth, cost.state.playerHealth, cost.state, texts);
    const bleed = next.trinketEffects.bleedOnCardHealthCost;
    if (!fromCard || cost.healthLost <= 0 || bleed <= 0 || getBattleOutcome(next) !== null) return next;
    const marked = addEnemyStatus(next, "bleed", bleed, { attackBuildup: false });
    emitMultiplyText(texts, "enemy", "bleed", marked.enemyStatuses.bleed - next.enemyStatuses.bleed);
    return marked;
  },
  crystalLoss: (state, amount, texts) =>
    resolveFollowUpHit(state, { source: "talent-fixed", damageType: "burn", amount }, texts),
  status: (state, effect, texts, feedback) => applyPlayerStatusEffect(state, effect, texts, { feedback }),
  chooseStatus: (pool, state) => pickRandom(pool, getBattleRng(state)),
  cleanse: (state, amount, texts, feedback) => removeHarmfulPlayerStatuses(state, amount, texts, { feedback }),
  cleanseStatus: (state, status, texts, feedback) => {
    if (state.playerStatuses[status] <= 0) return state;
    emitNoticeText(texts, "player", status, "", { signal: "cleanse", ...(feedback ? { feedback } : {}) });
    return applyCleanseHeals(setPlayerStatus(state, status, 0), texts);
  },
  gold: (state, amount, texts, feedback, theft = false) =>
    addGoldWithCombatText(state, amount, texts, { feedback, theft }),
  summon: (state, texts) => {
    const guarded =
      state.gearEffects.blockOnCompanionSummon > 0
        ? applyBlockReward(state, state.gearEffects.blockOnCompanionSummon, texts)
        : state;
    return applyArmorReward(guarded, guarded.trinketEffects.armorOnCompanionSummon, texts);
  },
});
