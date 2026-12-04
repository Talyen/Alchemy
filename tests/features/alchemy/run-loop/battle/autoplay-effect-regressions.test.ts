import { describe, expect, it } from "vitest";
import { canPlayCard } from "@/lib/battle";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { cardById, companionLibrary, defaultCompanionBondLevels } from "@/lib/game-data";
import { findBestPlayableHandCard } from "@/features/alchemy/run-loop/battle/playable-hand";
import { makeTestCard, patchBattleState } from "../../../../fixtures/battle";
import { makeDamageCard } from "../../../../fixtures/cards";
import { playerHealth, enemyHealth, manaPool } from "../../../../fixtures/battle-resources";

function readyBattle(patch: Parameters<typeof patchBattleState>[0]) {
  return patchBattleState({
    ...playerHealth(30),
    ...enemyHealth(100),
    ...manaPool(3),
    rng: () => 0.99,
    ...patch,
  });
}

describe("autoplay effect regressions", () => {
  it("preserves a large Block stack with Stand Firm at low Health", () => {
    const state = readyBattle({
      playerHealth: 10,
      playerStatuses: { block: 20 },
      hand: [cardById["stand-firm"]!, cardById["health-potion"]!],
    });
    expect(findBestPlayableHandCard(state)?.card.id).toBe("stand-firm");
    expect(playBattleCardResolved(state, "stand-firm", 0).state.flags.keepBlock).toBe(true);
  });

  it("uses Overflow healing for Block at full Health", () => {
    const state = readyBattle({
      talentEffects: { overhealToBlockRatio: 0.25 },
      hand: [cardById["health-potion"]!, cardById["fire-arrow"]!],
    });
    expect(playBattleCardResolved(state, "health-potion", 0).state.playerStatuses.block).toBe(2);
    expect(findBestPlayableHandCard(state)?.card.id).toBe("health-potion");
  });

  it("saves Poison Trap while the enemy must skip its turn", () => {
    const hand = [cardById["poison-trap"]!, cardById["fire-arrow"]!];
    expect(findBestPlayableHandCard(readyBattle({ hand }))?.card.id).toBe("poison-trap");
    const state = readyBattle({ hand, enemyCC: { stunSkipTurns: 1 } });
    expect(findBestPlayableHandCard(state)?.card.id).toBe("fire-arrow");
    const trapped = playBattleCardResolved(state, "poison-trap", 0).state;
    const turn = endPlayerTurn(trapped);
    expect(turn.kind).toBe("skipped");
    expect(turn.state.enemyStatuses.poison).toBe(0);
    expect(turn.state.pendingTurnStartEffects).toHaveLength(0);
  });

  it("accounts for Winterborn resisting Cold Snap's Freeze multiplication", () => {
    const attack = cardById["lightning-bolt"]!;
    const state = readyBattle({
      hand: [cardById["cold-snap"]!, attack],
      enemyStatuses: { freeze: 4 },
      enemyMitigation: { block: 1 },
      currentEnemy: { traits: [{ id: "winterborn", title: "Winterborn", description: "" }] },
    });
    expect(playBattleCardResolved(state, "cold-snap", 0).state.enemyStatuses.freeze).toBe(6);
    expect(findBestPlayableHandCard(state)?.card.id).toBe(attack.id);
  });

  it("chooses Exorcism's stored Burn damage over a weaker attack", () => {
    const state = readyBattle({ playerStatuses: { burn: 8 }, hand: [cardById.slash!, cardById.exorcism!] });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe("exorcism");
    const result = playBattleCardResolved(state, pick.card.id, pick.index).state;
    expect(result.enemyHealth).toBe(91);
    expect(result.playerStatuses.burn).toBe(0);
  });

  it("chooses Kindling's conditional triple damage only against an unburned target", () => {
    const hand = [cardById.fireball!, cardById.kindling!];
    const state = readyBattle({ hand });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe("kindling");
    expect(playBattleCardResolved(state, pick.card.id, pick.index).state.enemyHealth).toBe(97);
    expect(findBestPlayableHandCard(readyBattle({ hand, enemyStatuses: { burn: 1 } }))?.card.id).toBe("fireball");
  });

  it("recognizes Smelling Salts as defense before the enemy applies Stun or Freeze", () => {
    const state = readyBattle({
      playerHealth: 10,
      currentEnemy: { abilityIds: ["frostbolt"] },
      hand: [cardById.slash!, cardById["smelling-salts"]!],
    });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe("smelling-salts");
    const result = playBattleCardResolved(state, pick.card.id, pick.index).state;
    expect(result.flags.preventStunOrFreeze).toBe(true);
  });

  it("recognizes Shadowstep's guaranteed Dodge as defense at low Health", () => {
    const attack = makeDamageCard("physical", 9);
    const state = readyBattle({ playerHealth: 10, hand: [attack, cardById.shadowstep!] });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe("shadowstep");
    expect(playBattleCardResolved(state, pick.card.id, pick.index).state.flags.dodgeNextAttack).toBe(true);
  });

  it("values multiple Wishes instead of treating them as one Wish", () => {
    const card = makeTestCard({ id: "double-wish", effects: [{ kind: "wish", amount: 2 }] });
    const state = readyBattle({ hand: [cardById.wish!, card] });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe(card.id);
    const result = playBattleCardResolved(state, pick.card.id, pick.index).state;
    expect(result.wishOptions).not.toBeNull();
    expect(result.wishQueue).toHaveLength(1);
  });

  it("uses Bond and equipment damage when choosing an active Companion action", () => {
    const state = readyBattle({
      activeCompanion: companionLibrary.skeleton,
      talentEffects: { companionBondLevels: { ...defaultCompanionBondLevels, skeleton: 3 } },
      trinketEffects: { companionDamageBonus: 1 },
      hand: [makeDamageCard("physical", 7), cardById["pack-tactics"]!],
    });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe("pack-tactics");
    const result = playBattleCardResolved(state, pick.card.id, pick.index).state;
    expect(result.enemyHealth).toBe(90);
    expect(result.wishOptions).toBeNull();
  });

  it("values Mana Crystals' immediate Mana so a weakened attack does not strand the Crystal", () => {
    const weak = makeDamageCard("physical", 1, { id: "slash" });
    const state = readyBattle({ mana: 1, hand: [weak, cardById["mana-crystals"]!] });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe("mana-crystals");
    const result = playBattleCardResolved(state, pick.card.id, pick.index).state;
    expect(result.maxMana).toBe(4);
    expect(canPlayCard(result, result.hand[0]!, 0)).toBe(true);
  });

  it("does not spend Mana refreshing Shadowstep when both preparations are already armed", () => {
    const weak = makeDamageCard("physical", 2, { id: "slash" });
    const state = readyBattle({
      hand: [cardById.shadowstep!, weak],
      flags: { playNextCardTwice: true, dodgeNextAttack: true },
    });
    const pick = findBestPlayableHandCard(state)!;
    expect(pick.card.id).toBe("slash");
    const result = playBattleCardResolved(state, pick.card.id, pick.index).state;
    expect(result.flags.playNextCardTwice).toBe(false);
    expect(result.flags.dodgeNextAttack).toBe(true);
    expect(result.hand[0]?.id).toBe("shadowstep");
  });
});
