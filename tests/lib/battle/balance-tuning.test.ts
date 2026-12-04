import { makeDamageCard } from "../../fixtures/cards";
import { describe, expect, it } from "vitest";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { applyArmorStatusEffect } from "@/lib/battle/player-rewards";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { applyLeechHitHealing } from "@/lib/battle/stun-leech-resolution";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { regressionBattle, patchBattleState } from "../../fixtures/battle";
import { playFromHand } from "../../fixtures/play-from-hand";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth, manaPool } from "../../fixtures/battle-resources";

function resume(state: ReturnType<typeof patchBattleState>) {
  return { ...PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(state))), rng: () => 0.99 };
}

describe("balance tuning", () => {
  it("Layered survives resume and cannot amplify repeated or reactive Armor grants until the next turn", () => {
    const initial = regressionBattle({ gearEffects: { flatArmorGained: 2 } });
    const empty = applyArmorStatusEffect(initial, 0, []);
    expect(empty.flags.layeredArmorUsedThisTurn).toBe(false);
    const first = applyArmorStatusEffect(empty, 1, []);
    expect(first.playerStatuses.armor).toBe(3);
    const second = applyArmorStatusEffect(resume(first), 1, []);
    expect(second.playerStatuses.armor).toBe(4);
    expect(initial.flags.layeredArmorUsedThisTurn).toBe(false);
    const nextTurn = advanceToPlayerTurn(second);
    expect(applyArmorStatusEffect(nextTurn, 1, []).playerStatuses.armor - nextTurn.playerStatuses.armor).toBe(3);
  });

  it("Ironroot and Layered each pay once across repeated Nature effects and resume, then refresh next turn", () => {
    const nature = makeDamageCard("nature", 1, { id: "nature-hit", cost: 0 });
    const initial = regressionBattle({
      hand: [nature],
      ...enemyHealth(1000),
      flags: { playNextCardTwice: true },
      gearEffects: { armorOnNatureCard: 2, flatArmorGained: 1 },
    });
    const first = playBattleCardResolved(initial, nature.id, 0).state;
    expect(first.playerStatuses.armor).toBe(3);
    const restored = resume(first);
    const second = playFromHand(restored, nature).state;
    expect(second.playerStatuses.armor).toBe(3);
    const nextTurn = advanceToPlayerTurn(second);
    const third = playFromHand(nextTurn, nature).state;
    expect(third.playerStatuses.armor - nextTurn.playerStatuses.armor).toBe(3);
  });

  it("Deep Siphon improves card and incidental Leech without granting zero-damage healing", () => {
    const talentEffects = computeTalentEffects({ leech: ["leech-first-double"] });
    const initial = regressionBattle({ ...playerHealth(10, 30), talentEffects });
    expect(applyLeechHitHealing(initial, 2, [], true).playerHealth).toBe(12);
    expect(applyLeechHitHealing(initial, 2, [], false).playerHealth).toBe(12);
    expect(applyLeechHitHealing(initial, 0, [], true).playerHealth).toBe(10);
  });

  it("rounds each Leech bonus in order before Mending increases the final heal", () => {
    const initial = patchBattleState({
      ...playerHealth(10, 50),
      enemyStatuses: { bleed: 1 },
      encounterBenefits: ["blood-feast"],
      gearEffects: { leechHealBonusPercent: 50 },
      talentEffects: computeTalentEffects({
        leech: ["leech-desperate", "leech-first-double", "leech-nature-chance"],
        health: ["health-heal-boost"],
      }),
    });
    // Five damage gives 3 base Leech, then 6 from Desperate Siphon, 9 with Gear, and 10 with Deep Siphon.
    // Blood Feast doubles that to 20, Affliction Siphon raises it to 22, and Mending restores 24.
    expect(applyLeechHitHealing(initial, 5, []).playerHealth).toBe(34);
  });

  it("Meteor spends temporary Mana and cannot activate Mana Flare", () => {
    const card = cardById.meteor!;
    const initial = regressionBattle({
      hand: [card],
      ...manaPool(4),
      ...enemyHealth(100),
      talentEffects: computeTalentEffects({ mana: ["mana-flare"] }),
    });
    const result = playBattleCardResolved(initial, card.id, 0).state;
    expectBattleState(result, { mana: 2, maxMana: 4, enemyHealth: 93, enemyStatuses: { burn: 7 } });
    expect(result.exhausted.map((entry) => entry.id)).toContain("meteor");
  });
});
