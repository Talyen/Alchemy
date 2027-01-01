import { describe, expect, it } from "vitest";
import type { CombatTextEvent } from "@/lib/battle";
import { largestEnemyHit, type CombatantHealth } from "@/features/alchemy/run-loop/battle/combat-emphasis";
import { prepareCombatFeedback } from "@/features/alchemy/run-loop/battle/combat-feedback-model";
import { damageText } from "../../../../fixtures/combat-text";

const health = (scale: number, defeated = false): CombatantHealth => ({
  player: { scale: 30, defeated: false },
  enemy: { scale, defeated },
});
const prepare = (events: CombatTextEvent[], state?: CombatantHealth) =>
  prepareCombatFeedback(events, 1, 0, 1050, state);
const emphasisOf = (events: CombatTextEvent[], state?: CombatantHealth) => {
  const { bursts, impacts } = prepare(events, state);
  return { text: bursts[0]?.entries[0]?.emphasis, portrait: impacts.enemyImpactCue?.emphasis };
};

describe("combat emphasis", () => {
  it("reserves emphasis for hits worth a large share of Health", () => {
    expect(emphasisOf([damageText("enemy", "physical", 7)], health(40))).toEqual({});
    expect(emphasisOf([damageText("enemy", "physical", 8)], health(40))).toEqual({ text: "big", portrait: "big" });
    expect(emphasisOf([damageText("enemy", "physical", 14)], health(40))).toEqual({
      text: "crushing",
      portrait: "crushing",
    });
  });

  it("holds hits on the hero to a higher share", () => {
    const portrait = (amount: number) =>
      prepare([damageText("player", "physical", amount)], health(40)).impacts.playerImpactCue?.emphasis;
    expect([8, 9, 15].map(portrait)).toEqual([undefined, "big", "crushing"]);
  });

  it("keeps ordinary feedback when no Health is supplied", () => {
    expect(emphasisOf([damageText("enemy", "physical", 40)])).toEqual({});
  });

  it("tells the portrait which reactions struck it", () => {
    const { impacts } = prepare(
      [
        {
          target: "enemy",
          kind: "notice",
          signal: "reaction",
          reactionId: "shatter",
          text: "Shatter",
          stat: "physical",
        },
        damageText("enemy", "physical", 9),
      ],
      health(40),
    );
    expect(impacts.enemyImpactCue?.reactionIds).toEqual(["shatter"]);
    expect(impacts.enemyImpactCue?.reactionColors).toHaveLength(2);
  });

  it("marks only the largest hit of a killing action, however small", () => {
    const { bursts, impacts } = prepare(
      [damageText("enemy", "physical", 1), damageText("enemy", "burn", 2)],
      health(40, true),
    );
    expect(bursts[0]!.entries.map((entry) => entry.emphasis)).toEqual([undefined, "lethal"]);
    expect(impacts.enemyImpactCue?.emphasis).toBe("lethal");
  });

  it("never emphasizes Block loss or changes the source events", () => {
    const events = [damageText("enemy", "block", 40)];
    const before = structuredClone(events);
    expect(emphasisOf(events, health(40))).toEqual({});
    expect(events).toEqual(before);
  });

  it("celebrates only a new best hit on a boss, once there is a mark to beat", () => {
    const boss = (amounts: number[], bestEnemyHit: number) =>
      prepare(
        amounts.map((amount, index) => damageText("enemy", index === 0 ? "physical" : "burn", amount)),
        { ...health(200), bestEnemyHit },
      );
    const emphases = (amounts: number[], best: number) =>
      boss(amounts, best).bursts[0]!.entries.map((entry) => entry.emphasis);
    expect(emphases([9], 0)).toEqual([undefined]);
    expect(emphases([9], 9)).toEqual([undefined]);
    expect(emphases([10, 12], 9)).toEqual([undefined, "record"]);
    expect(emphases([4], 2)).toEqual([undefined]);
    expect(boss([10], 9).impacts.enemyImpactCue?.emphasis).toBe("record");
    expect(largestEnemyHit(boss([10, 12], 9).bursts, [])).toBe(12);
  });
});
