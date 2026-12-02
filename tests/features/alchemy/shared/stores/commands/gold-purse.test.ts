import {
  mutateGameplayForTest,
  initializeBattleForTest as initializeActiveBattle,
  resetRunDomainStore,
  setRunProgress,
  setRunSession,
} from "../../../../../helpers/run-domain-store-test";
import { beforeEach, expect, it } from "vitest";
import { deductGold, setGold } from "@/features/alchemy/shared/stores/commands/run-session-write-port";
import { commitResolvedBattle } from "@/features/alchemy/shared/stores/commands/write/run-battle";
import { readActiveRun, readBattle, readRunProfile } from "@/features/alchemy/shared/stores/session/run-reads";
import { makeTestBattleState } from "../../../../../fixtures/battle";
import { defaultGameSession } from "@/app/application-session";
import { commitCardPlay } from "@/features/alchemy/shared/stores/commands/battle-commands";
import { computeVictoryGold } from "@/features/alchemy/run-loop/navigation/reward-math";
import { cardById } from "@/lib/game-data";

beforeEach(() => {
  resetRunDomainStore();
});

it("profile gold write port deducts gold and clamps at zero", () => {
  setRunProgress({ gold: 10 });
  mutateGameplayForTest((draft) => deductGold(draft, 4));
  expect(readRunProfile(defaultGameSession).gold).toBe(6);
  mutateGameplayForTest((draft) => deductGold(draft, 10));
  expect(readRunProfile(defaultGameSession).gold).toBe(0);
});

it("settles a committed Coin Offering without turning its cost into multiplied victory Gold", () => {
  const offering = cardById["coin-offering"]!;
  setRunProgress({ gold: 10 });
  setRunSession({ hasActiveRun: true });
  mutateGameplayForTest((draft) =>
    initializeActiveBattle(draft, makeTestBattleState({ gold: 10, mana: 3, hand: [offering] })),
  );
  const before = readBattle(defaultGameSession).battleState;
  expect(commitCardPlay(before, 0, offering.id, defaultGameSession)).not.toBeNull();
  const purseGold = readRunProfile(defaultGameSession).gold;
  const battleState = readBattle(defaultGameSession).battleState;
  expect(purseGold).toBe(8);
  expect(battleState.gold).toBe(8);
  expect(
    computeVictoryGold({
      battleState,
      purseGold,
      runBoons: [],
      gold: 15,
      eliteBonus: 0,
      generousBonus: 0,
      bossBonus: 0,
      talentGoldPerCombat: 0,
      goldMultiplier: 2,
    }),
  ).toEqual({ earnedBeforeMultiplier: 15, persistedGold: 38 });
});

it.each([
  { purse: 200, expected: 207, earned: 7 },
  { purse: Number.MAX_SAFE_INTEGER - 1, expected: Number.MAX_SAFE_INTEGER, earned: 1 },
])("commits a battle Gold change onto the live purse ($purse)", ({ purse, expected, earned }) => {
  setRunProgress({ gold: 100 });
  setRunSession({ hasActiveRun: true });
  mutateGameplayForTest((draft) => initializeActiveBattle(draft, makeTestBattleState({ gold: 100 })));
  const before = readBattle(defaultGameSession).battleState;
  mutateGameplayForTest((draft) => {
    setGold(draft, purse);
    commitResolvedBattle(draft, before, { ...before, gold: before.gold + 7 });
  });
  expect(readRunProfile(defaultGameSession).gold).toBe(expected);
  expect(readBattle(defaultGameSession).battleState.gold).toBe(expected);
  expect(readActiveRun(defaultGameSession).runGoldEarned).toBe(earned);
  expect(readBattle(defaultGameSession)).not.toHaveProperty("pendingBattleTransition");
});

it("records Gold gained during an action even if that action also spent Gold", () => {
  setRunProgress({ gold: 10 });
  setRunSession({ hasActiveRun: true });
  mutateGameplayForTest((draft) => initializeActiveBattle(draft, makeTestBattleState({ gold: 10 })));
  const before = readBattle(defaultGameSession).battleState;
  mutateGameplayForTest((draft) =>
    commitResolvedBattle(draft, before, {
      ...before,
      gold: 9,
      flags: { ...before.flags, goldSpentOnCards: 3 },
    }),
  );
  expect(readRunProfile(defaultGameSession).gold).toBe(9);
  expect(readActiveRun(defaultGameSession).runGoldEarned).toBe(2);
});
