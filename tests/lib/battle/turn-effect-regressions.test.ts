import { describe, expect, it } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { cardById } from "@/lib/game-data";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { withBattleState, regressionBattle, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { playerHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeEffectCard } from "../../fixtures/cards";

describe("card costs and turn-start effects", () => {
  it("pays a corrupted card's Health cost despite Aetherward", () => {
    const card = makeEffectCard(cardEffect.loseHealth(2), cardEffect.heal(4));
    const state = patchBattleState({
      hand: [card],
      playerHealth: 10,
      mana: 3,
      gearEffects: { damageReductionPerMana: 1 },
    });
    const result = playBattleCardResolved(state, card.id, 0).state;
    expect(result.playerHealth).toBe(12);
  });

  it("Cauterize cleanses without damaging or Burning the hero", () => {
    const card = cardById.cauterize!;
    const state = patchBattleState({
      hand: [card],
      playerHealth: 10,
      playerStatuses: { poison: 3 },
    });
    const result = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(result, { playerHealth: 10, enemyHealth: 29, enemyStatuses: { burn: 1 } });
    expect(result.playerStatuses).toMatchObject({ poison: 0, burn: 0 });
  });

  it("Bread no longer queues a delayed healing pulse", () => {
    const card = cardById.bread!;
    const state = patchBattleState({ hand: [card], ...playerHealth(10, 14) });
    const eaten = playBattleCardResolved(state, card.id, 0).state;
    expect(eaten.playerHealth).toBe(14);
    expect(eaten.pendingTurnStartEffects).toHaveLength(0);
    const result = advanceToPlayerTurn(
      withBattleState(eaten, { playerStatuses: { poison: 3 }, talentEffects: { cleanseOnCardOverheal: true } }),
    );
    expect(result.playerStatuses.poison).toBe(3);
  });

  it.each(["scheduled damage", "Mask"])("cancels a queued Wish after a %s kill", (source) => {
    const state = regressionBattle({
      deck: [makeTestCard()],
      enemyHealth: 1,
      playerStatuses: { poison: source === "Mask" ? 2 : 0 },
      trinketEffects: { plagueDoctorPoisonCleanse: source === "Mask" ? 2 : 0 },
      talentEffects: { goldOnWish: 5 },
      pendingTurnStartEffects: [
        { remainingTurns: 1, effects: [cardEffect.damage("physical", 10)] },
        { remainingTurns: 1, effects: [cardEffect.wish(1)] },
      ],
    });
    const result = advanceToPlayerTurn(state);
    expect(result.enemyHealth).toBe(0);
    expect(result.wishOptions).toBeNull();
    expect(result.gold).toBe(state.gold);
  });

  it("does not award Poison Leech after Burn has killed the enemy", () => {
    const state = patchBattleState({
      playerHealth: 10,
      enemyHealth: 1,
      enemyStatuses: { burn: 2, poison: 8 },
      talentEffects: { poisonLeechChance: 100 },
    });
    const result = tickEnemyStatuses(state, []);
    expectBattleState(result, { enemyHealth: 0, playerHealth: 10 });
  });
});
