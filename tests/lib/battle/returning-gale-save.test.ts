import { expect, it } from "vitest";
import { getTransmutationVariants } from "@/lib/alchemist/transmutation";
import { battleSnapshot } from "@/lib/battle/battle-snapshot";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { processArcheryEchoes } from "@/lib/battle/unique-card-effects";
import { cardById, enemyById } from "@/lib/game-data";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { regressionBattle } from "../../fixtures/battle";
import { enemyHealth } from "../../fixtures/battle-resources";

it("resuming a Returning Gale echo preserves damage earned by spending Block", () => {
  const bash = cardById["shield-bash"]!;
  const arrow = getTransmutationVariants(bash, "archery", [bash])[0]!.result;
  const state = regressionBattle({
    currentEnemy: enemyById.skeleton!,
    hand: [arrow],
    playerStatuses: { block: 1998 },
    gearEffects: { archeryEchoNextTurn: 1 },
    ...enemyHealth(5000),
  });
  const played = playBattleCardResolved(state, arrow.id, 0).state;
  const live = processArcheryEchoes(played, []);
  expect(played.enemyHealth - live.enemyHealth).toBe(500);
  const resumed = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(played))));
  expect(processArcheryEchoes({ ...resumed, rng: () => 0.99 }, []).enemyHealth).toBe(live.enemyHealth);
});
