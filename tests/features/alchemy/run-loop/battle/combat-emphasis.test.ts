import { describe, expect, it } from "vitest";
import type { CombatTextEvent } from "@/lib/battle";
import type { CombatantHealth } from "@/features/alchemy/run-loop/battle/combat-emphasis";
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
    expect(emphasisOf([damageText("enemy", "physical", 9)], health(40))).toEqual({});
    expect(emphasisOf([damageText("enemy", "physical", 10)], health(40))).toEqual({ text: "big", portrait: "big" });
    expect(emphasisOf([damageText("enemy", "physical", 16)], health(40))).toEqual({
      text: "crushing",
      portrait: "crushing",
    });
  });

  it("keeps ordinary feedback when no Health is supplied", () => {
    expect(emphasisOf([damageText("enemy", "physical", 40)])).toEqual({});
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
});
