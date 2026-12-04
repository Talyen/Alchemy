import { expect, it } from "vitest";
import { cardById } from "@/lib/game-data";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { findBestPlayableHandCard } from "@/features/alchemy/run-loop/battle/playable-hand";
import { patchBattleState, type BattleStatePatch } from "../../../../fixtures/battle";
import { playerHealth, enemyHealth, manaPool } from "../../../../fixtures/battle-resources";

function hand(ids: string[], patch: BattleStatePatch = {}) {
  return patchBattleState({
    hand: ids.map((id) => cardById[id]!),
    ...manaPool(1, 3),
    ...enemyHealth(100),
    ...playerHealth(2, 40),
    deathsDoorUsed: true,
    rng: () => 0.99,
    currentEnemy: { traits: [], abilityIds: ["slash", "stab"] },
    lastEnemyAbilityId: "slash",
    ...patch,
  });
}

it("autoplay uses Gut Punch to survive a hit that Slash would leave lethal", () => {
  const state = hand(["slash", "gut-punch"]);
  const next = playBattleCardResolved(state, "gut-punch", 1).state;
  expect(endPlayerTurn(next).state.playerHealth).toBeGreaterThan(0);
  expect(endPlayerTurn(playBattleCardResolved(state, "slash", 0).state).state.playerHealth).toBe(0);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("gut-punch");
});

it("autoplay clears lethal Burn with Pass the Flame before the handoff", () => {
  const state = hand(["slash", "pass-the-flame"], { playerStatuses: { burn: 2 }, enemyCC: { stunSkipTurns: 1 } });
  expect(endPlayerTurn(playBattleCardResolved(state, "pass-the-flame", 1).state).state.playerHealth).toBe(2);
  expect(endPlayerTurn(playBattleCardResolved(state, "slash", 0).state).state.playerHealth).toBe(0);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("pass-the-flame");
});

it("autoplay prepares Phoenix Feather to survive a lethal attack", () => {
  const state = hand(["slash", "phoenix-feather"]);
  expect(endPlayerTurn(playBattleCardResolved(state, "phoenix-feather", 1).state).state.playerHealth).toBeGreaterThan(
    0,
  );
  expect(findBestPlayableHandCard(state)?.card.id).toBe("phoenix-feather");
  expect(
    findBestPlayableHandCard(hand(["slash", "phoenix-feather"], { playerStatuses: { phoenixFeather: 1 } }))?.card.id,
  ).toBe("slash");
});

it("autoplay uses Smelling Salts against a Chilling encounter with Physical abilities", () => {
  const state = hand(["slash", "smelling-salts"], {
    playerHealth: 1,
    currentEnemy: { traits: [{ id: "chilling", title: "Chilling", description: "" }], abilityIds: ["slash", "block"] },
  });
  const guarded = endPlayerTurn(playBattleCardResolved(state, "smelling-salts", 1).state).state;
  expect(guarded.flags.preventStunOrFreeze).toBe(false);
  expect(guarded.playerHealth).toBe(1);
  expect(endPlayerTurn(playBattleCardResolved(state, "slash", 0).state).state.playerHealth).toBe(0);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("smelling-salts");
});

it("autoplay values only additional Mana from a second Reserve", () => {
  const state = hand(["reserve", "slash"], {
    playerHealth: 40,
    mana: 3,
    deck: [cardById.block!],
    flags: { reserveMana: 2 },
  });
  const next = playBattleCardResolved(state, "reserve", 0).state;
  expect(next.pendingTurnStartEffects).toHaveLength(1);
  expect(next.flags.reserveMana).toBe(2);
  expect(findBestPlayableHandCard(state)?.card.id).toBe("slash");
});
