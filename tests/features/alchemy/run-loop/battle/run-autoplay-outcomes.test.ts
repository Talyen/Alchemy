import { expect, it } from "vitest";
import { findBestPlayableHandCard } from "@/features/alchemy/run-loop/battle/playable-hand";
import { cardById } from "@/lib/game-data";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { patchBattleState, type BattleStatePatch } from "../../../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../../../fixtures/battle-resources";

function battle(ids: string[], patch: BattleStatePatch) {
  return patchBattleState({
    ...playerHealth(30),
    ...enemyHealth(100),
    rng: () => 0.99,
    hand: ids.map((id) => cardById[id]!),
    ...patch,
  });
}

it("autoplay can use a fully resisted Exorcism at one Health", () => {
  const state = battle(["exorcism"], {
    playerHealth: 1,
    deathsDoorUsed: true,
    playerStatuses: { burn: 4 },
    gearEffects: { resistBurn: 60 },
  });
  const result = playBattleCardResolved(state, "exorcism", 0).state;
  expect(result.playerHealth).toBe(1);
  expect(result.enemyHealth).toBeLessThan(100);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("exorcism");
  expect(findBestPlayableHandCard({ ...state, gearEffects: { ...state.gearEffects, resistBurn: 0 } })).toBeNull();
});

it("low-Health autoplay uses Stitch Up to clear Bleed and heal", () => {
  const state = battle(["slash", "stitch-up"], { playerHealth: 2, playerStatuses: { bleed: 1 } });
  expect(playBattleCardResolved(state, "stitch-up", 1).state.playerHealth).toBe(3);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("stitch-up");
});

it("autoplay does not count Freeze multiplication while enemy control prevents buildup", () => {
  const state = battle(["cold-snap", "slash"], { enemyCC: { stunSkipTurns: 1 }, enemyStatuses: { freeze: 10 } });
  const result = playBattleCardResolved(state, "cold-snap", 0).state;
  expect(result.enemyStatuses.freeze).toBe(10);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("slash");
});

it("autoplay saves Fester when Frozen Poison already preserves the next tick", () => {
  const state = battle(["fester", "slash"], {
    enemyCC: { freezeSkipTurns: 1 },
    enemyStatuses: { poison: 30 },
    talentEffects: { freezePreventsPoisonDecay: true },
  });
  expect(endPlayerTurn(state).state.enemyStatuses.poison).toBe(30);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("slash");
});

it("autoplay does not spend Stand Firm to retain Block already kept by Unbroken", () => {
  const state = battle(["stand-firm", "slash"], {
    encounterBenefits: ["unbroken"],
    playerStatuses: { block: 20 },
    enemyCC: { stunSkipTurns: 1 },
  });
  expect(findBestPlayableHandCard(state)?.card.id).toBe("slash");
  expect(endPlayerTurn(state).state.playerStatuses.block).toBe(20);
});
