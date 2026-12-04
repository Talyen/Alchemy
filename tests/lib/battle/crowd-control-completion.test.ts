import { expect, it } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { regressionBattle } from "../../fixtures/battle";
import { enemyHealth } from "../../fixtures/battle-resources";
import { expectBattleState } from "../../helpers/battle-assertions";

it.each(["frostbolt", "bash"])(
  "crowd control requires a surviving target a lethal %s cannot control a defeated enemy or grant control rewards",
  (id) => {
    const card = { ...cardById[id]!, uid: 1 };
    const state = regressionBattle({
      hand: [card],
      ...enemyHealth(3, 30),
      talentEffects: computeTalentEffects({
        freeze: ["freeze-block-healing"],
        stun: ["stun-next-free", "stun-block-grant"],
      }),
    });
    const result = playBattleCardResolved(state, id, 0);
    expect(result.state.enemyHealth).toBe(0);
    expect(result.state.enemyCC.stunSkipTurns + result.state.enemyCC.freezeSkipTurns).toBe(0);
    expectBattleState(result.state, { playerStatuses: { block: 0 }, flags: { nextCardCostReduction: 0 } });
    expect(result.combatTexts.some((event) => event.kind === "notice" && ["stun", "freeze"].includes(event.stat))).toBe(
      false,
    );
  },
);
