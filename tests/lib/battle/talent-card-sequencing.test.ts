import { processCompanionTurnStart } from "@/lib/battle/companion";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { applyLeechHealing } from "@/lib/battle/stun-leech-resolution";
import { companionLibrary } from "@/lib/game-data";
import { describe, expect, it, vi } from "vitest";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { makeTestCard } from "../../fixtures/cards";
import * as talentBattle from "../../fixtures/talent-battle";
import { withBattleState } from "../../fixtures/battle";
import { expectBattleState } from "../../helpers/battle-assertions";
import { playerHealth, manaPool } from "../../fixtures/battle-resources";

describe("Talent card sequencing", () => {
  const { talents, battle, attack, play } = talentBattle;

  it("overhealed Leech keeps its Mana roll without awarding Health-restoration benefits or spending their RNG", () => {
    const rng = vi.fn(() => 0);
    const state = battle({
      ...playerHealth(30),
      ...manaPool(0, 4),
      rng,
      talentEffects: { manaOnLeechChance: 50, leechGoldChance: 50 },
      gearEffects: { leechBlockChance: 50, thornsOnLeechWithoutThorns: 3 },
    });
    const next = applyLeechHealing(state, 4, []);
    expectBattleState(next, { mana: 1, playerHealth: 30 });
    expect(next.playerStatuses).toMatchObject({ block: 0, thorns: 0 });
    expect(next.gold).toBe(state.gold);
    expect(rng).toHaveBeenCalledOnce();
    expect(state.mana).toBe(0);
  });

  it("accumulates Coordinated Strike and spends it on only one Companion damage packet", () => {
    let state = battle({
      talentEffects: talents("companion", "companion-tame"),
      activeCompanion: {
        ...companionLibrary.wolf,
        turnStartEffects: [
          { kind: "damage", damageType: "physical", amount: 1 },
          { kind: "damage", damageType: "physical", amount: 1 },
        ],
      },
    });
    state = play(play(state, attack("1")), attack("2"));
    expect(state.flags.companionNextAttackBonus).toBe(2);
    const after = processCompanionTurnStart(state, []);
    expect(state.enemyHealth - after.enemyHealth).toBe(4);
    expect(after.flags.companionNextAttackBonus).toBe(0);
    expect(after.enemyHealth - processCompanionTurnStart(after, []).enemyHealth).toBe(2);
  });

  it("keeps a Companion bonus through a utility action and consumes a dodged attack", () => {
    const state = battle({
      activeCompanion: companionLibrary["golden-retriever"],
      flags: { companionNextAttackBonus: 4 },
    });
    expect(processCompanionTurnStart(state, []).flags.companionNextAttackBonus).toBe(4);
    expect(
      processCompanionTurnStart({ ...state, activeCompanion: companionLibrary.wolf, rng: () => 0 }, []).flags
        .companionNextAttackBonus,
    ).toBe(0);
  });

  it("Follow-through boosts every damage effect on the second Archery card and resets next turn", () => {
    const arrow = {
      ...attack("arrow"),
      tags: ["archery" as const],
      effects: [cardEffect.damage("physical", 2), cardEffect.damage("physical", 2)],
    };
    const state = battle({ talentEffects: talents("archery", "archery-hail") });
    const first = play(state, arrow);
    const second = play(first, arrow);
    const third = play(second, arrow);
    expect(state.enemyHealth - first.enemyHealth).toBe(4);
    expect(first.enemyHealth - second.enemyHealth).toBe(6);
    expect(second.enemyHealth - third.enemyHealth).toBe(4);
    const nextTurn = advanceToPlayerTurn(third);
    expect(nextTurn.enemyHealth - play(nextTurn, arrow).enemyHealth).toBe(4);
  });

  it("Armor Siphon steals before damage once per card, including doubled card effects", () => {
    const card = makeTestCard({
      ...attack("leech", "holy"),
      effects: [cardEffect.damage("holy", 1, { lifesteal: true }), cardEffect.damage("holy", 1, { lifesteal: true })],
    });
    const state = battle({
      talentEffects: talents("leech", "leech-trinket-siphon"),
      enemyMitigation: { armor: 8 },
      flags: { playNextCardTwice: true },
    });
    expect(play(state, card).playerStatuses.armor).toBe(1);
    expect(play(withBattleState(state, { enemyMitigation: { armor: 0 } }), card).playerStatuses.armor).toBe(0);
  });

  it("Bramblegrowth and Briar Patch no longer depend on card sequences", () => {
    const state = battle({
      rng: () => 0.99,
      talentEffects: {
        ...talents("nature", "nature-natural-armor", "nature-briar-patch"),
        thornsOnNatureDamageChance: 100,
        natureBleedChance: 100,
      },
    });
    const nature = play(state, attack("nature", "nature"));
    expect(nature.playerStatuses.thorns).toBeGreaterThan(0);
    expect(nature.enemyStatuses.bleed).toBeGreaterThan(0);
  });
});
