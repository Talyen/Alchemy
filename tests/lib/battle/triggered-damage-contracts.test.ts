import { describe, expect, it } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { detonateEnemyStatuses, projectEnemyDotDamage } from "@/lib/battle/dot-resolve";
import { resolveFollowUpHit } from "@/lib/battle/follow-up-hit-resolution";
import { dealEnemyScaledDamage } from "@/lib/battle/scaled-damage";
import type { CombatTextEvent } from "@/lib/battle/types";
import { tickEnemyStatuses } from "@/lib/battle/status-ticks";
import { cardById, companionLibrary, trinketById } from "@/lib/game-data";
import { withBattleState, regressionBattle } from "../../fixtures/battle";
import { playFromHand } from "../../fixtures/play-from-hand";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";
import { damageText } from "../../fixtures/combat-text";
import { expectBattleState } from "../../helpers/battle-assertions";

describe("triggered damage contracts", () => {
  it.each([
    {
      cardId: "bash",
      statuses: { stun: 49, poison: 5 },
      talents: { poisonDamageBonusVsPoisoned: 1 },
      trinket: { thunderstoneDamageOnStun: 6 },
      health: 89,
    },
    {
      cardId: "frostbolt",
      statuses: { freeze: 49 },
      talents: { freezeDamageBonusVsFrozen: 1 },
      trinket: { frozenHeartDamage: 6 },
      health: 90,
    },
  ])(
    "$cardId's control damage receives the matching vulnerability bonus",
    ({ cardId, statuses, talents, trinket, health }) => {
      const card = cardById[cardId]!;
      const state = regressionBattle({
        hand: [card],
        // Keep Poison below Toxic Shock's setup.
        ...enemyHealth(100, 200),
        enemyStatuses: statuses,
        talentEffects: talents,
        trinketEffects: trinket,
      });
      expect(playBattleCardResolved(state, card.id, 0).state.enemyHealth).toBe(health);
    },
  );

  it("Sundering Charm removes Armor before Icy Heart and derived Stun mitigation", () => {
    const card = cardById.frostbolt!;
    const state = regressionBattle({
      hand: [card],
      ...enemyHealth(100),
      enemyStatuses: { freeze: 49 },
      enemyMitigation: { armor: 8 },
      trinketEffects: { frozenHeartDamage: 6, sunderingArmorPiercing: 2 },
    });
    const frozen = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(frozen, { enemyHealth: 96, enemyMitigation: { armor: 4 } });

    const stunned = resolveFollowUpHit(
      regressionBattle({ enemyMitigation: { armor: 2 }, trinketEffects: { sunderingArmorPiercing: 2 } }),
      { source: "talent-derived", damageType: "stun", amount: 2 },
      [],
    );
    expectBattleState(stunned, { enemyHealth: 28, enemyMitigation: { armor: 0 } });

    const protectedEnemy = regressionBattle({
      enemyMitigation: { armor: 2, block: 10 },
      trinketEffects: { sunderingArmorPiercing: 2 },
    });
    const blocked = resolveFollowUpHit(protectedEnemy, { source: "talent-fixed", damageType: "stun", amount: 2 }, []);
    expect(blocked.enemyHealth).toBe(protectedEnemy.enemyHealth);
    expect(blocked.enemyMitigation).toMatchObject({ armor: 0, block: 8 });
    const roundedAway = resolveFollowUpHit(
      protectedEnemy,
      { source: "talent-derived", damageType: "stun", amount: 0.25 },
      [],
    );
    expect(roundedAway.enemyMitigation).toEqual(protectedEnemy.enemyMitigation);
  });

  it("reports absorbed Block separately from Physical damage after Sundering Charm", () => {
    const state = regressionBattle({
      enemyMitigation: { block: 3, armor: 4 },
      trinketEffects: { sunderingArmorPiercing: 2 },
    });
    const texts: CombatTextEvent[] = [];
    const hit = dealEnemyScaledDamage(state, 9, "physical", texts);
    expect(hit.enemyHealth).toBe(state.enemyHealth - 4);
    expect(hit.enemyMitigation).toMatchObject({ block: 0, armor: 1 });
    expect(texts).toMatchObject([
      damageText("enemy", "block", 3),
      damageText("enemy", "armor", 2, { impact: false }),
      damageText("enemy", "physical", 4),
    ]);
  });

  it("Bleeding Out scales natural and projected Bleed ticks without increasing stacks", () => {
    const state = regressionBattle({
      ...playerHealth(5, 30),
      ...enemyHealth(100),
      enemyStatuses: { bleed: 8 },
      talentEffects: { bleedDesperateMultiplier: 1.25 },
      gearEffects: { bleedDecaysByHalf: 1 },
    });
    const ticked = tickEnemyStatuses(state, []);
    expectBattleState(ticked, { enemyHealth: 90, enemyStatuses: { bleed: 4 } });
    expect(projectEnemyDotDamage(state, "bleed", "remaining-ticks")).toBe(19);
    expect(detonateEnemyStatuses(state, ["bleed"], [], "remaining-ticks").enemyHealth).toBe(81);
    expect(projectEnemyDotDamage({ ...state, playerHealth: 15 }, "bleed", "remaining-ticks")).toBe(15);
    const sharedBurn = withBattleState(state, {
      enemyStatuses: { burn: 8, bleed: 0 },
      gearEffects: { sharedBurnBleedBonuses: 1 },
    });
    expect(tickEnemyStatuses(sharedBurn, []).enemyHealth).toBe(90);
    expect(projectEnemyDotDamage(sharedBurn, "burn", "remaining-ticks")).toBe(19);
  });

  it("Meteorite describes the card hit it doubles, while Companion Burn preserves it", () => {
    const state = regressionBattle({
      ...enemyHealth(100),
      activeCompanion: companionLibrary.phoenix,
      trinketEffects: { firstBurnDoubled: true },
    });
    const companion = processCompanionTurnStart(state, []);
    expectBattleState(companion, { enemyHealth: 99, flags: { firstBurnTrinketDoubledUsed: false } });
    const card = cardById.fireball!;
    const played = playFromHand(companion, card).state;
    expect(played.enemyHealth).toBe(95);
    expect(trinketById.meteorite!.descriptionLines.join(" ")).toContain("Burn card hit");
  });

  it("Companion removal cannot trigger Consume Gear or Poison ticks", () => {
    const card = cardById["wolf-companion"]!;
    const state = regressionBattle({
      hand: [card],
      ...enemyHealth(100),
      enemyStatuses: { poison: 4 },
      gearEffects: { armorOnConsume: 2, poisonTickOnConsume: 1 },
    });
    const summoned = playBattleCardResolved(state, card.id, 0).state;
    expect(summoned.exhausted).toContainEqual(card);
    expectBattleState(summoned, { playerStatuses: { armor: 0 }, enemyHealth: 100 });
  });
});
