import { describe, expect, it } from "vitest";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle } from "../../fixtures/battle";
import { enemyHealth } from "../../fixtures/battle-resources";
import { makeEffectCard } from "../../fixtures/cards";

describe("current catalog interactions", () => {
  it.each([7, 9, 10])("Mana Flare respects %i starting enemy Block after a Crystal-spending hit", (block) => {
    const card = makeEffectCard(cardEffect.damage("burn", 7), { kind: "lose-max-mana", amount: 1 });
    const state = regressionBattle({
      hand: [card],
      maxMana: 3,
      ...enemyHealth(100),
      enemyMitigation: { block },
      talentEffects: computeTalentEffects({ mana: ["mana-flare"] }),
    });
    const result = playBattleCardResolved(state, card.id, 0).state;
    expect(result.maxMana).toBe(2);
    const flareDamage = 10 - block;
    expect(result.enemyHealth).toBe(100 - flareDamage);
    expect(result.enemyMitigation.block).toBe(0);
    expect(result.enemyStatuses.burn).toBe(flareDamage);
  });

  it.each([2, 3, 10])("Sun-Struck Shield checks depletion of all %i Block on a Sundered Guard attack", (block) => {
    const state = regressionBattle({
      playerStatuses: { block },
      ...enemyHealth(100),
      talentEffects: computeTalentEffects({ block: ["block-reduce-burn"] }),
      currentEnemy: { traits: [{ id: "sundered-guard", title: "Sundered Guard", description: "" }] },
    });
    const result = applyEnemyAbility(state, cardById["slash"]!, []);
    expect(result.playerStatuses.block).toBe(block === 10 ? 4 : 0);
    expect(result.enemyHealth).toBe(block === 10 ? 100 : 99);
  });
});
