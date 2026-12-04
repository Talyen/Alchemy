import { expect, it } from "vitest";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { cardById } from "@/lib/game-data";
import { patchBattleState } from "../../fixtures/battle";
import { playerHealth } from "../../fixtures/battle-resources";

function endWithSolace(mana: number, patch: NonNullable<Parameters<typeof patchBattleState>[0]>) {
  const state = patchBattleState({
    ...patch,
    mana,
    maxMana: 3,
    ...playerHealth(15, 30),
    encounterBenefits: ["restorative"],
    playerStatuses: { block: 10, burn: 1 },
    gearEffects: { healCleanseChance: 25, manaOnCleanse: 1, ...patch.gearEffects },
    enemyCC: { stunSkipTurns: 1 },
    deck: [cardById.slash!],
    rng: () => 0,
  });
  const turn = endPlayerTurn(state);
  expect(turn.kind).toBe("skipped");
  if (turn.kind === "haste") throw new Error("unexpected Haste");
  expect(turn.enemyTurnStartState.mana).toBe(mana + 1);
  return turn.state;
}

it("Dark Recovery records an empty Mana pool before end-turn healing", () => {
  expect(endWithSolace(0, { talentEffects: { manaAfterEmptyTurn: 1 } }).mana).toBe(4);
});
it("Wellspring requires Mana left by the player", () => {
  expect(endWithSolace(0, { talentEffects: { wellspringKeepMana: 1 } }).mana).toBe(3);
});
it("Reserve carries only Mana left by the player", () => {
  expect(endWithSolace(1, { flags: { reserveMana: 2 } }).mana).toBe(4);
});
it("Stillwater Bastion protects Block using the Mana left by the player", () => {
  expect(endWithSolace(0, { gearEffects: { blockProtectedPerUnspentMana: 2 } }).playerStatuses.block).toBe(5);
});
it("Deepwell requires full Mana when the player ends the turn", () => {
  expect(endWithSolace(2, { gearEffects: { fullManaBlockRetentionPercent: 70 } }).playerStatuses.block).toBe(5);
});
