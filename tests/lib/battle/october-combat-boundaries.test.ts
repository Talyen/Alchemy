import { describe, expect, it } from "vitest";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { tickPlayerStatuses } from "@/lib/battle/status-ticks";
import { dealSelfDamage } from "@/lib/battle/status-helpers";
import { regressionBattle, patchBattleState } from "../../fixtures/battle";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";

describe("current combat boundaries", () => {
  it("Sniff Out receives Archery damage bonuses and Trophy Shot's kill reward", () => {
    const card = cardById["sniff-out"]!;
    const state = regressionBattle({
      hand: [card],
      ...enemyHealth(4, 40),
      gearEffects: { flatArrowDamage: 2 },
      talentEffects: computeTalentEffects({ archery: ["archery-hail", "archery-trophy-shot"] }),
      flags: { archeryCardsPlayedThisTurn: 1 },
    });
    const result = playBattleCardResolved(state, card.id, 0).state;
    expect(result.enemyHealth).toBe(0);
    expect(result.gold - state.gold).toBe(2);
    expect(result.flags.nextArcheryCardFree).toBe(true);
  });

  it.each(["burn", "bleed"] as const)(
    "%s ticks and typed self-damage apply resistance before elemental Armor",
    (status) => {
      const state = patchBattleState({
        ...playerHealth(30),
        playerStatuses: { [status]: 10, armor: 5 },
        talentEffects: { armorMitigatesBurn: true, armorMitigatesBleed: true },
        gearEffects: { resistBurn: 50, resistBleed: 50 },
      });
      for (const next of [tickPlayerStatuses(state, []), dealSelfDamage(state, 10, status, []).state]) {
        expect(next.playerHealth).toBe(status === "burn" ? 26 : 30);
        expect(next.playerStatuses.armor).toBe(status === "burn" ? 4 : 5);
      }
    },
  );
});
