import { describe, expect, it } from "vitest";
import { cardById, type BattleCard } from "@/lib/game-data";
import { computeCardPayment } from "@/lib/battle/card-cost-rules";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle, patchBattleState } from "../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";

describe("card context regressions", () => {
  it("grants the Burn card Talent discount to Cauterize's utility effects", () => {
    const card = cardById.cauterize!;
    const state = patchBattleState({
      mana: 0,
      hand: [card],
      playerStatuses: { poison: 2 },
      talentEffects: { firstBurnCardFree: true },
    });
    expect(computeCardPayment(state, card)).toMatchObject({ effectiveCost: 0, affordable: true });
    const played = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(played, { playerStatuses: { poison: 0 }, flags: { firstBurnCardFreeUsed: true } });
  });

  it.each(["venom-arrow"])("%s retains its pooled Archery hit after saving", (id) => {
    const card = cardById[id]!;
    const state = regressionBattle({
      hand: [card],
      ...playerHealth(5, 100),
      ...enemyHealth(200),
      talentEffects: { consumeHealMultiplier: 0.2, consumeDamageBonusPercent: 20, flatArrowDamage: 2 },
    });
    const played = playBattleCardResolved(state, card.id, 0).state;
    const resumed = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(played)));
    const next = advanceToPlayerTurn({ ...resumed, currentEnemy: played.currentEnemy, rng: () => 0.99 });
    expect(played.enemyHealth).toBe(196);
    expect(next.enemyHealth).toBe(played.enemyHealth);
  });

  it("resumes legacy delayed effects without inventing source-card bonuses", () => {
    const state = patchBattleState({
      playerHealth: 5,
      talentEffects: { consumeHealMultiplier: 0.2 },
      pendingTurnStartEffects: [{ remainingTurns: 1, effects: [cardEffect.heal(4)] }],
    });
    const resumed = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(state)));
    expect(advanceToPlayerTurn({ ...resumed, rng: () => 0.99 }).playerHealth).toBe(9);
  });

  it("retains source-card healing, Consume, and Archery bonuses on saved delayed effects", () => {
    const card: BattleCard = {
      ...cardById["concussive-shot"]!,
      consume: true,
      effects: [
        {
          kind: "repeat-over-turns",
          remainingTurns: 1,
          effects: [cardEffect.heal(4), cardEffect.damage("physical", 2)],
        },
      ],
    };
    const played = playBattleCardResolved(
      patchBattleState({
        hand: [card],
        ...playerHealth(5, 100),
        ...enemyHealth(200),
        talentEffects: { consumeHealMultiplier: 0.2, consumeDamageBonusPercent: 20, flatArrowDamage: 2 },
      }),
      card.id,
      0,
    ).state;
    const resumed = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(played)));
    const next = advanceToPlayerTurn({ ...resumed, currentEnemy: played.currentEnemy, rng: () => 0.99 });
    expect(next.playerHealth - played.playerHealth).toBe(5);
    expect(played.enemyHealth - next.enemyHealth).toBe(5);
  });
});
