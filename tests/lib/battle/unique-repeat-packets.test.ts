import { describe, expect, it } from "vitest";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { addPlayerStatus } from "@/lib/battle/status-state";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { attack, battle, play } from "../../fixtures/unique-gear-battle";
import { withBattleState } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";

describe("Unique damage repeats retain the resolved attack", () => {
  it("Returning Gale echoes Poison Dagger's conversion without spending a newly prepared conversion", () => {
    const arrow = attack("physical", { tags: ["archery"] });
    const played = play(battle({ gearEffects: { archeryEchoNextTurn: 1 }, flags: { nextHitPoison: true } }), arrow);
    expect(played.uniqueGear.archeryEchoes[0]?.effects).toEqual([{ kind: "damage", damageType: "poison", amount: 10 }]);
    const echoed = advanceToPlayerTurn(withBattleState(played, { flags: { nextHitPoison: true } }));
    expectBattleState(echoed, { enemyStatuses: { poison: 15 }, flags: { nextHitPoison: true } });
  });

  it("Everkeen repeats the Leech granted by Predator's Focus", () => {
    const charged = addPlayerStatus(
      battle({ playerHealth: 50, gearEffects: { forgeReadiesPhysicalRepeat: 1 }, flags: { nextHitLeech: true } }),
      "forge",
      1,
    );
    const result = play(charged, attack("physical"));
    expectBattleState(result, { playerHealth: 62, flags: { nextHitLeech: false } });
  });

  it("Kingbreaker adds Armor after a critical and scales it separately on a Returning Gale echo", () => {
    const played = play(
      battle({
        flags: { nextHitCrit: true },
        gearEffects: { archeryEchoNextTurn: 1, armorIncreasesStun: 1 },
        enemyMitigation: { armor: 8 },
      }),
      attack("stun", { tags: ["archery"], effects: [cardEffect.damage("stun", 5)] }),
    );
    // The critical doubles the 5 Stun damage, then adds 8 Armor.
    expectBattleState(played, { enemyHealth: 982, enemyMitigation: { armor: 7 } });
    // The echo rounds half of 5 to 3, adds half of 7 Armor, then rounds to 7.
    expect(advanceToPlayerTurn(played).enemyHealth).toBe(975);
  });
});
