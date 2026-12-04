import { describe, expect, it } from "vitest";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { createMixedPotion, doublePotionPotency } from "@/lib/alchemist";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { resolveFollowUpHit } from "@/lib/battle/follow-up-hit-resolution";
import { resolveStunTrigger } from "@/lib/battle/stun-leech-resolution";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { validateCardDescriptionParity } from "@/lib/content-validation/card-parity";
import { resolvePlayerHit } from "@/lib/battle/hit-resolution";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeDamageCard, makeEffectCard } from "../../fixtures/cards";

const drawingPotion = {
  ...cardById["health-potion"]!,
  corrupted: true,
  descriptionLines: [
    ...cardById["health-potion"]!.descriptionLines.filter((line) => line !== "Consume"),
    "Draw a card",
    "Consume",
  ],
  effects: [...cardById["health-potion"]!.effects, cardEffect.drawCards(1)],
};

describe("player-facing card and trinket regressions", () => {
  it.each(["card", "talent-fixed", "talent-derived", "reflection", "player-follow-up"] as const)(
    "caps Holy rewards at Health lost through the %s hit path while retaining lethal rewards",
    (source) => {
      const card = makeDamageCard("holy", 20);
      const state = regressionBattle({
        hand: [card],
        ...enemyHealth(3, 100),
        enemyMitigation: { block: 4 },
        ...playerHealth(20, 40),
        talentEffects: { holyBlockChance: 100, holyGoldChance: 100, holyReflectionBlockLostPercent: 100 },
        gearEffects: { flatBlockGained: 2 },
      });
      const result =
        source === "card"
          ? playBattleCardResolved(state, card.id, 0).state
          : source === "reflection"
            ? resolvePlayerHit(state, { source: "reflected-holy", blockLost: 20 }, [])
            : resolveFollowUpHit(state, { source, damageType: "holy", amount: 20 }, []);
      expect(result.enemyHealth).toBe(0);
      expect(result.gold).toBe(source === "player-follow-up" ? 0 : 3);
      expect(result.playerStatuses.block).toBe(5);
    },
  );

  it.each(["card", "talent-fixed", "player-follow-up", "thunderstone"] as const)(
    "Lucky Clover excludes overkill through the %s hit path",
    (source) => {
      const card = makeDamageCard("nature", 20);
      const state = regressionBattle({
        hand: [card],
        ...enemyHealth(3, 100),
        enemyMitigation: { block: 4 },
        enemyStatuses: { stun: 100 },
        trinketEffects: { luckyCloverGoldChance: 100, thunderstoneDamageOnStun: source === "thunderstone" ? 20 : 0 },
      });
      const result =
        source === "card"
          ? playBattleCardResolved(state, card.id, 0).state
          : source === "thunderstone"
            ? resolveStunTrigger(state, [])
            : resolveFollowUpHit(
                state,
                source === "player-follow-up"
                  ? { source: "player-follow-up", damageType: "nature", amount: 20 }
                  : { source: "talent-fixed", damageType: "nature", amount: 20 },
                [],
              );
      expectBattleState(result, { enemyHealth: 0, gold: 3 });
    },
  );

  it.each([
    { health: 100, block: 4, chance: 100, reward: 16 },
    { health: 100, block: 20, chance: 100, reward: 0 },
    { health: 3, block: 0, chance: 0, reward: 0 },
  ])(
    "preserves ordinary Holy reward chances and mitigation: $health/$block/$chance",
    ({ health, block, chance, reward }) => {
      const card = makeDamageCard("holy", 20);
      const state = regressionBattle({
        hand: [card],
        enemyHealth: health,
        enemyMaxHealth: 100,
        enemyMitigation: { block },
        talentEffects: { holyBlockChance: chance, holyGoldChance: chance },
      });
      const result = playBattleCardResolved(state, card.id, 0).state;
      expect(result.gold).toBe(reward);
      expect(result.playerStatuses.block).toBe(reward);
    },
  );

  it("Rooted reacts once to a repeated Nature card whose damage is inside a chance branch", () => {
    const card = makeEffectCard({
      kind: "chance",
      probability: 0.5,
      successEffects: [cardEffect.damage("nature", 2)],
      failureEffects: [cardEffect.heal(2)],
    });
    const state = regressionBattle({
      hand: [card],
      flags: { playNextCardTwice: true },
      currentEnemy: { traits: [{ id: "rooted", title: "Rooted", description: "" }] },
    });
    expect(playBattleCardResolved(state, card.id, 0).state.enemyMitigation.block).toBe(1);
  });

  it("Lucky Clover rewards Nature retaliation but not Physical Stun gear damage", () => {
    const base = regressionBattle({
      ...enemyHealth(100),
      trinketEffects: { luckyCloverGoldChance: 100 },
    });
    expect(resolveFollowUpHit(base, { source: "player-follow-up", damageType: "nature", amount: 4 }, []).gold).toBe(4);
    const stunned = patchBattleState({
      ...base,
      enemyStatuses: { stun: 100 },
      gearEffects: { damageOnStunPhysical: 4 },
    });
    expect(resolveStunTrigger(stunned, []).gold).toBe(0);
  });

  it.each(["hit", "tick"])("Parasitic Bloom leeches once from actual Poison %s damage", (source) => {
    const card = cardById["acid-potion"]!;
    const state = regressionBattle({
      hand: [card],
      ...playerHealth(10, 40),
      ...enemyHealth(2, 100),
      enemyStatuses: { poison: source === "tick" ? 3 : 0 },
      trinketEffects: { parasiticBloomLeechChance: 100 },
    });
    const result = source === "hit" ? playBattleCardResolved(state, card.id, 0).state : tickEnemyStatuses(state, []);
    expect(result.playerHealth).toBe(11);
  });

  it("mixed and strengthened Potions describe their increased implicit card draw", () => {
    for (const potion of [createMixedPotion(drawingPotion, drawingPotion), doublePotionPotency(drawingPotion)]) {
      const draw = potion.effects.find((effect) => effect.kind === "draw-cards")!;
      expect(potion.descriptionLines).toContain(`Draw ${draw.amount} cards`);
      expect(validateCardDescriptionParity(potion)).toEqual([]);
    }
    expect(drawingPotion.descriptionLines).toContain("Draw a card");
  });

  it("Distillation and Brewmaster increase draw after Strong Spirits and mixing", () => {
    const strong = doublePotionPotency(drawingPotion);
    const potion = createMixedPotion(strong, strong);
    const state = regressionBattle({
      hand: [potion],
      ...enemyHealth(100),
      deck: Array.from({ length: 6 }, (_, index) => makeTestCard({ id: `draw-${index}` })),
      talentEffects: computeTalentEffects({ consume: ["consume-distillation", "consume-brewmaster"] }),
    });
    expect(playBattleCardResolved(state, potion.id, 0).state.hand).toHaveLength(5);
  });

  it("reflectBlockedAttackAsHoly triggers enemy threshold reactions before paying kill rewards", () => {
    const state = patchBattleState({
      ...enemyHealth(6, 10),
      currentEnemy: { traits: [{ id: "second-wind", title: "Second Wind", description: "" }] },
      talentEffects: { holyReflectionBlockLostPercent: 100 },
      gearEffects: { healOnKill: 10 },
      ...playerHealth(20, 30),
    });
    // Enemy has 6 HP out of 10. Reflected holy damage of 4 drops enemy to 2 HP (crosses half-health 5 HP).
    // Second wind triggers and heals the enemy. Enemy should not be considered killed, so healOnKill shouldn't fire prematurely.
    const result = resolvePlayerHit(state, { source: "reflected-holy", blockLost: 4 }, []);
    expect(result.flags.secondWindTriggered).toBe(true);
    expect(result.enemyHealth).toBeGreaterThan(2);
    expect(result.playerHealth).toBe(20);
  });
});
