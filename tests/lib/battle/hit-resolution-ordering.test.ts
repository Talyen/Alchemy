import { expect, it, vi } from "vitest";
import { applyCardEffects, type CombatTextEvent } from "@/lib/battle";
import { resolveFollowUpHit } from "@/lib/battle/follow-up-hit-resolution";
import { applyBlockedAttackRetaliation } from "@/lib/battle/player-defensive-reactions";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { withBattleState, regressionBattle, patchBattleState } from "../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { damageText, statusText, healText } from "../../fixtures/combat-text";
import { makeEffectCard, makeDamageCard } from "../../fixtures/cards";

it("settles an Obsidian Hammer kill before paying the parent Leech without adding random draws", () => {
  const rng = vi.fn(() => 0.99);
  const state = patchBattleState({
    rng,
    ...enemyHealth(16, 40),
    ...playerHealth(10, 30),
    playerStatuses: { forge: 8 },
    trinketEffects: { forgeStunThreshold: 4, forgeStunAmount: 2 },
    gearEffects: { goldOnKill: 2 },
  });
  const card = makeEffectCard(cardEffect.damage("physical", 6, { lifesteal: true }));
  const texts: CombatTextEvent[] = [];
  const result = applyCardEffects(state, card, texts, {
    manaAtStart: state.mana,
    origin: "played-card",
  });
  expect(result).toMatchObject({
    enemyHealth: 0,
    playerHealth: 17,
    gold: state.gold + 2,
    playerStatuses: { forge: 8 },
    flags: { killRewardsPaid: true },
  });
  expect(texts).toEqual([
    damageText("enemy", "stun", 2, { feedback: "secondary" }),
    statusText("player", "gold", 2, { feedback: "secondary" }),
    healText("player", "health", 7, { feedback: "secondary" }),
    damageText("enemy", "physical", 14, { feedback: "primary" }),
  ]);
  expect(rng).toHaveBeenCalledTimes(2);
});

it("preserves Holy reflection reward timing and does not spend Forge", () => {
  const state = patchBattleState({
    ...enemyHealth(5, 20),
    ...playerHealth(4, 20),
    playerStatuses: { forge: 2 },
    enemyStatuses: { burn: 1 },
    talentEffects: { holyReflectionBlockLostPercent: 100 },
    gearEffects: { healOnBurnEnemyDefeated: 3 },
    trinketEffects: { boneCharmHealOnKill: 2 },
  });
  const texts: CombatTextEvent[] = [];
  const result = applyBlockedAttackRetaliation(state, 6, texts, true);
  expect(result).toEqual(withBattleState(state, { enemyHealth: 0, playerHealth: 9, flags: { killRewardsPaid: true } }));
  expect(texts).toEqual([damageText("enemy", "holy", 6, { healthLost: 5 }), healText("player", "health", 5)]);
});

it("does not retaliate without Holy reflection", () => {
  const state = patchBattleState({ playerStatuses: { block: 6 } });
  const texts: CombatTextEvent[] = [];
  expect(applyBlockedAttackRetaliation(state, 6, texts, true)).toBe(state);
  expect(texts).toEqual([]);
});

it("limits poisoned-target Armor piercing to a real card source", () => {
  const state = regressionBattle({
    ...enemyHealth(20),
    enemyMitigation: { armor: 4 },
    enemyStatuses: { poison: 1 },
    gearEffects: { poisonedAttacksPierce: 1 },
  });
  const card = makeDamageCard("physical", 6);
  expect(applyCardEffects(state, card, []).enemyHealth).toBe(14);
  expect(
    resolveFollowUpHit(state, { source: "player-follow-up", damageType: "physical", amount: 6 }, []).enemyHealth,
  ).toBe(18);
});
