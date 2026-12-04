import { describe, expect, it, vi } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { tickPlayerStatuses, tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { applyPoisonTalentRiders } from "@/lib/battle/damage-status-riders";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { cardById } from "@/lib/game-data";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { regressionBattle, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { playerHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";
import { makeEffectCard } from "../../fixtures/cards";

describe("combat interaction regressions", () => {
  it("self-inflicted Burn earns Desperate Guard before later card healing returns above half", () => {
    const card = makeEffectCard({ kind: "self-damage", damageType: "burn", amount: 1 }, cardEffect.heal(2));
    const state = patchBattleState({
      hand: [card],
      ...playerHealth(15, 30),
      playerStatuses: { armor: 1, poison: 1 },
      talentEffects: {
        armorBreakBlock: 3,
        healthThresholdBlockOnce: { threshold: 50, amount: 6 },
      },
      rng: () => 0,
    });
    const next = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(next, { playerHealth: 16, flags: { desperateGuardUsed: true }, playerStatuses: { block: 9 } });
    expect(state.playerStatuses.armor).toBe(1);
  });

  it.each(["poison", "bleed"] as const)("Block protection halves %s ticks exactly once", (status) => {
    const state = regressionBattle({
      ...playerHealth(30),
      playerStatuses: { block: 1, [status]: 8 },
      talentEffects: { blockHalvesPoisonDamage: true, blockHalvesBleedDamage: true },
    });
    expect(tickPlayerStatuses(state, []).playerHealth).toBe(26);
  });

  it("Winter's Credit does not trigger Second Wind from its Block payment", () => {
    const card = cardById["cold-snap"]!;
    const state = regressionBattle({
      hand: [card],
      mana: 0,
      ...playerHealth(10, 30),
      playerStatuses: { block: 3 },
      gearEffects: { blockPaysFreezeMana: 1 },
      talentEffects: { blockDepletedHeal: 1 },
    });
    const result = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(result, { cardsPlayedThisTurn: 1, playerStatuses: { block: 0 }, playerHealth: 10 });
  });

  it.each(["poison", "bleed"] as const)("Desperate Siphon doubles triggered %s Leech", (status) => {
    const state = regressionBattle({
      ...playerHealth(5, 30),
      enemyStatuses: { [status]: 8 },
      pendingBleedLeechHealing: status === "bleed" ? 8 : 0,
      talentEffects: { leechDesperateMultiplier: 100, poisonLeechChance: 100 },
    });
    const result = status === "poison" ? applyPoisonTalentRiders(state, 8, []) : tickEnemyStatuses(state, []);
    expect(result.playerHealth).toBe(13);
  });

  it("a damaging second automatic play triggers Holy Retribution after a utility first play", () => {
    const card = makeTestCard({
      tags: ["burn"],
      effects: [
        {
          kind: "chance",
          probability: 0.5,
          successEffects: [cardEffect.damage("burn", 1)],
          failureEffects: [cardEffect.gainGold(1)],
        },
      ],
    });
    const rng = vi
      .fn(() => 0.99)
      .mockReturnValueOnce(0) // Dodge
      .mockReturnValueOnce(0) // Dance of Blades
      .mockReturnValueOnce(0) // draw
      .mockReturnValueOnce(0.99) // first utility branch
      .mockReturnValueOnce(0); // repeated attack branch
    const state = patchBattleState({
      deck: [card],
      ...playerHealth(20, 30),
      currentEnemy: { traits: [{ id: "holy-retribution", title: "Holy Retribution", description: "" }] },
      gearEffects: { dodgeDrawAndPlay: 1 },
      talentEffects: { burnCardPlayTwiceChance: 100 },
      rng,
    });
    const result = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 1 }, [], {
      canDodge: true,
    });
    expect(result.dodged).toBe(true);
    expect(result.state.enemyHealth).toBeLessThan(state.enemyHealth);
    expect(result.state.gold).toBe(state.gold + 1);
    expectBattleState(result.state, { playerHealth: 19, flags: { holyRetributionUsedThisTurn: true } });
  });

  it("fatal Cinder Skin from Laughing Guard stops later Dodge healing and rewards", () => {
    const rng = vi.fn(() => 0.99).mockReturnValueOnce(0);
    const state = patchBattleState({
      ...playerHealth(1, 30),
      deathsDoorUsed: true,
      playerStatuses: { block: 1 },
      currentEnemy: { traits: [{ id: "cinder-skin", title: "Cinder Skin", description: "" }] },
      gearEffects: { dodgeSpendsPreservedBlock: 1, healOnDodge: 2 },
      talentEffects: { nextArcheryCardFreeOnDodge: true },
      rng,
    });
    const result = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 1 }, [], {
      canDodge: true,
    });
    expect(result.dodged).toBe(true);
    expectBattleState(result.state, { playerHealth: 0, flags: { nextArcheryCardFree: false } });
  });
});
