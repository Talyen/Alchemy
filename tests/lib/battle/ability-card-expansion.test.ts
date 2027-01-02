import { describe, expect, it } from "vitest";
import { battleSnapshot, getBattleCardDescriptionInspection, resolveBattleAction } from "@/lib/battle";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { tickEnemyPoison } from "@/lib/battle/status-ticks";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import {
  cardById,
  characters,
  companionLibrary,
  defaultCompanionBondLevels,
  getOfferableCardPoolView,
} from "@/lib/game-data";
import { extractKeywordIds } from "@/lib/keyword-text";
import { expansionCards } from "@/lib/game-data/cards/library/expansion";
import { companionTierItems } from "@/lib/homestead/companions";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { withBattleState, makeTestCard, patchBattleState, type BattleStatePatch } from "../../fixtures/battle";
import { playFromHand } from "../../fixtures/play-from-hand";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth, manaPool } from "../../fixtures/battle-resources";
import { makeEffectCard } from "../../fixtures/cards";

const never = () => 0.99;
const enemyHit = { kind: "damage", damageType: "physical", amount: 6 } as const;
const baseline = (patch: BattleStatePatch = {}) =>
  patchBattleState({
    ...playerHealth(30, 40),
    ...enemyHealth(50),
    appliesFightPacing: false,
    rng: never,
    ...patch,
  });

function play(id: string, patch: BattleStatePatch = {}) {
  return playBattleCardResolved(baseline({ ...patch, hand: [cardById[id]!] }), id, 0).state;
}

describe("general-pool ability cards", () => {
  it("offers the new cards while leaving authored hero decks fixed", () => {
    const ids = [...expansionCards.map((card) => card.id), "hedgehog-companion"];
    expect(ids).toHaveLength(23);
    const starters = new Set(Object.values(characters).flatMap((hero) => hero.startingDeck.map((card) => card.id)));
    for (const id of ids) {
      expect(getOfferableCardPoolView().map((card) => card.id)).toContain(id);
      expect(starters.has(id)).toBe(false);
      expect(cardById[id]?.cost).toBe(1);
      const descriptionLines = cardById[id]!.descriptionLines;
      expect(descriptionLines.every((line) => !line.endsWith("."))).toBe(true);
      expect(extractKeywordIds(descriptionLines.join("\n")).length).toBeGreaterThanOrEqual(1);
      expect(extractKeywordIds(descriptionLines.join("\n")).length).toBeLessThanOrEqual(3);
    }
  });

  it("rejects extra payments atomically and reuses the paid Thorns on a repeated cast", () => {
    const withoutGold = baseline({ gold: 1, mana: 2, hand: [cardById["coin-offering"]!] });
    expect(playBattleCardResolved(withoutGold, "coin-offering", 0).state).toBe(withoutGold);
    const offered = play("coin-offering", { gold: 2 });
    expectBattleState(offered, { gold: 0, flags: { goldSpentOnCards: 2 } });
    expect(offered.wishOptions).not.toBeNull();
    expect(offered.wishQueue).toHaveLength(1);
    const volley = play("thorn-volley", { playerStatuses: { thorns: 5 }, flags: { playNextCardTwice: true } });
    expectBattleState(volley, { playerStatuses: { thorns: 2 }, enemyHealth: 38 });
    const smallVolley = play("thorn-volley", { playerStatuses: { thorns: 1 } });
    expectBattleState(smallVolley, { playerStatuses: { thorns: 0 }, enemyHealth: 48 });
    const crystal = play("crack-crystal", { maxMana: 2, mana: 2 });
    expectBattleState(crystal, { maxMana: 1, mana: 4 });
    expect(crystal.exhausted.some((card) => card.id === "crack-crystal")).toBe(true);
  });

  it("fires Slow Fuse on the Haste turn and keeps Poison Trap for the next enemy attack", () => {
    const state = baseline({
      hand: [cardById["poison-trap"]!, cardById["slow-fuse"]!],
      playerStatuses: { haste: 1 },
    });
    const trapped = playBattleCardResolved(state, "poison-trap", 0).state;
    const armed = playBattleCardResolved(trapped, "slow-fuse", 0).state;
    expect(armed.enemyHealth).toBe(50);

    const extraTurn = endPlayerTurn(armed);
    expect(extraTurn.kind).toBe("haste");
    expect(extraTurn.state.enemyHealth).toBe(46);
    expect(extraTurn.state.pendingTurnStartEffects).toEqual(trapped.pendingTurnStartEffects);

    const attack = makeEffectCard(enemyHit, enemyHit);
    const sprung = applyEnemyAbility(extraTurn.state, attack, []);
    expect(sprung.enemyHealth).toBe(43);
    expect(sprung.pendingTurnStartEffects).toEqual([]);
  });

  it("restores a lethal Poison Trap and expires a trap after a skipped enemy turn", () => {
    const armed = play("poison-trap", { enemyHealth: 3 });
    const restored = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(armed))));
    const attack = makeEffectCard(enemyHit);
    const sprung = applyEnemyAbility({ ...restored, rng: never }, attack, []);
    expectBattleState(sprung, { enemyHealth: 0, playerHealth: 30 });
    expect(sprung.pendingTurnStartEffects).toEqual([]);

    const skipped = endPlayerTurn(play("poison-trap", { enemyCC: { stunSkipTurns: 1 } }));
    expect(skipped.kind).toBe("skipped");
    expect(skipped.state.enemyHealth).toBe(50);
    expect(skipped.state.pendingTurnStartEffects).toEqual([]);
  });

  it("preserves Poison only on the next natural tick and applies Gut Punch to one landed enemy hit", () => {
    const festering = play("fester", { enemyStatuses: { poison: 10 } });
    const extra = tickEnemyPoison(festering, [], false);
    expect(extra.enemyStatuses.poison).toBeLessThan(10);
    expect(extra.flags.preserveEnemyPoison).toBe(true);
    const natural = tickEnemyPoison(extra, [], true);
    expect(natural.enemyStatuses.poison).toBe(extra.enemyStatuses.poison);
    expect(natural.flags.preserveEnemyPoison).toBe(false);

    const punched = play("gut-punch");
    const missed = resolveEnemyAttackHit(withBattleState(punched, { flags: { dodgeNextAttack: true } }), enemyHit, [], {
      canDodge: true,
    });
    expect(missed.state.flags.gutPunchReduction).toBe(2);
    const weakened = resolveEnemyAttackHit(missed.state, enemyHit, [], { canDodge: true });
    expect(weakened.healthDamage).toBe(4);
    const normal = resolveEnemyAttackHit(weakened.state, enemyHit, [], { canDodge: true });
    expect(normal.healthDamage).toBe(6);
  });

  it("deducts exactly 2 damage from a scaled attack hit", () => {
    const state = play("gut-punch");
    const hit = resolveEnemyAttackHit(state, enemyHit, [], { canDodge: true, amountMultiplier: 2 });
    expect(hit.healthDamage).toBe(10);
    expect(hit.state.flags.gutPunchReduction).toBe(0);
  });

  it("saves Concussive Shot through a utility turn and halves every hit of one attack", () => {
    const shot = play("concussive-shot");
    expectBattleState(shot, { enemyHealth: 49, enemyStatuses: { stun: 1 } });
    const saved = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(shot))));
    const waiting = applyEnemyAbility({ ...saved, rng: never }, cardById.block!, []);
    expect(waiting.reactions.weakenNextAttack).toBe(true);
    const attack = makeEffectCard(enemyHit, enemyHit);
    const weakened = applyEnemyAbility(waiting, attack, []);
    const ordinary = applyEnemyAbility(weakened, attack, []);
    expect(waiting.playerHealth - weakened.playerHealth).toBe(6);
    expect(weakened.reactions.weakenNextAttack).toBe(false);
    expect(weakened.playerHealth - ordinary.playerHealth).toBe(12);
  });

  it("arms the weakening even if the shot misses and refreshes an existing half-damage effect", () => {
    const first = play("concussive-shot", { rng: () => 0 });
    expectBattleState(first, { enemyHealth: 50, reactions: { weakenNextAttack: true } });
    const shot = cardById["concussive-shot"]!;
    const second = playBattleCardResolved({ ...first, hand: [shot], rng: never }, shot.id, 0).state;
    const hit = applyEnemyAbility(second, makeEffectCard(enemyHit), []);
    expect(second.playerHealth - hit.playerHealth).toBe(3);
  });

  it("preserves the stronger flat reduction on saved versions of Concussive Shot after Gut Punch", () => {
    const legacy = makeTestCard({ id: "concussive-shot", effects: [{ kind: "weaken-next-hit", amount: 8 }] });
    const punched = play("gut-punch");
    const armed = playFromHand(punched, legacy).state;
    const dodged = resolveEnemyAttackHit(withBattleState(armed, { flags: { dodgeNextAttack: true } }), enemyHit, [], {
      canDodge: true,
    });
    expect(dodged.state.flags.gutPunchReduction).toBe(8);
    const weakened = resolveEnemyAttackHit(dodged.state, enemyHit, [], { canDodge: true, amountMultiplier: 2 });
    expect(weakened.healthDamage).toBe(4);
    expect(resolveEnemyAttackHit(weakened.state, enemyHit, [], { canDodge: true }).healthDamage).toBe(6);
  });

  it("leaves an unaffordable Bladedance card in the deck without reporting a draw", () => {
    const offering = cardById["coin-offering"]!;
    const receipts: number[] = [];
    const state = {
      ...baseline({
        gold: 1,
        deck: [offering],
        nextCardUid: 20,
        flags: { dodgeNextAttack: true },
        gearEffects: { dodgeDrawAndPlay: 1 },
        rng: () => 0,
      }),
      onCardsDrawn: (uids: readonly number[]) => receipts.push(...uids),
    };
    const result = resolveEnemyAttackHit(state, enemyHit, [], { canDodge: true }).state;
    expect(result.deck).toEqual([offering]);
    expectBattleState(result, { gold: 1, nextCardUid: 20 });
    expect(receipts).toEqual([]);
  });

  it("resolves Burning and Frozen conditions before the attack", () => {
    expect(play("flash-freeze").enemyHealth).toBe(48);
    expect(play("flash-freeze", { enemyStatuses: { burn: 5 } }).enemyHealth).toBe(46);
    expect(play("ice-pick", { enemyMitigation: { armor: 9 } }).enemyMitigation.armor).toBe(9);
    const frozen = play("ice-pick", { enemyCC: { freezeSkipTurns: 1 }, enemyMitigation: { armor: 9 } });
    expect(frozen.enemyMitigation.armor).toBe(0);
    expect(frozen.enemyHealth).toBeLessThan(50);
  });

  it("shows Flash Freeze's actual damage with and without Burning, including Frostburn gear", () => {
    const card = cardById["flash-freeze"]!;
    const patch = { gearEffects: { freezeAttackBonusVsBurning: 2 }, hand: [card] };
    for (const burn of [0, 1]) {
      const state = baseline({ ...patch, enemyStatuses: { burn } });
      expect(getBattleCardDescriptionInspection(card, state).descriptionLines).toEqual([
        "Deal 2 Freeze damage",
        "Against Burning enemies, deal 8 Freeze damage instead",
      ]);
      expect(playBattleCardResolved(state, card.id, 0).state.enemyHealth).toBe(burn > 0 ? 42 : 48);
    }
  });

  it("applies Forge costs, Purge, Block removal and keyword draws in effect order", () => {
    const forge = play("forge-armor", { playerStatuses: { forge: 2 } });
    expect(forge.playerStatuses).toMatchObject({ forge: 1, armor: 3 });
    const purged = play("purifying-light", { enemyMitigation: { armor: 3, forge: 5 } });
    expect(purged.enemyMitigation).toMatchObject({ armor: 0, forge: 5 });
    expect(purged.enemyHealth).toBe(49);
    const hooked = play("hook-arrow", { enemyMitigation: { block: 4 } });
    expectBattleState(hooked, { enemyMitigation: { block: 0 }, enemyHealth: 49 });
    const smith = play("smiths-kit", { deck: [cardById.slash!, cardById.anvil!] });
    expect(smith.playerStatuses.armor).toBe(1);
    expect(smith.hand.map((card) => card.id)).toEqual(["anvil"]);
  });

  it("uses actual Health and status stacks for Brambles and Pass the Flame", () => {
    const brambles = play("blood-brambles", { playerStatuses: { block: 8 } });
    expect(brambles.playerHealth).toBe(29);
    expect(brambles.playerStatuses).toMatchObject({ thorns: 8, block: 8 });
    const passed = play("pass-the-flame", { playerStatuses: { burn: 4 }, enemyStatuses: { burn: 3 } });
    expectBattleState(passed, { playerStatuses: { burn: 0 }, enemyStatuses: { burn: 7 }, enemyHealth: 50 });
  });

  it("lets Stitch Up cleanse Bleed from an enemy attack before its first tick", () => {
    const stitchUp = cardById["stitch-up"]!;
    const state = baseline({
      deck: [stitchUp],
      currentEnemy: { abilityIds: ["fangs"] },
    });
    const hit = endPlayerTurn(state);
    expectBattleState(hit.state, {
      turnPhase: "player",
      playerStatuses: { bleed: 2 },
      pendingEnemyBleedLeechHealing: 2,
      playerHealth: 28,
    });
    expect(hit.combatTexts).not.toContainEqual(expect.objectContaining({ stat: "bleed", periodic: true }));

    const stitched = playBattleCardResolved(hit.state, stitchUp.id, 0).state;
    expectBattleState(stitched, { playerStatuses: { bleed: 0 }, pendingEnemyBleedLeechHealing: 0, playerHealth: 30 });
  });

  it("carries Mana once and preserves Stand Firm’s Block through a Haste turn", () => {
    const retained = play("stand-firm", { playerStatuses: { block: 8 } });
    const haste = advanceToPlayerTurn(retained, [], { hasteTurn: true });
    expectBattleState(haste, { flags: { keepBlock: true }, playerStatuses: { armor: 2 } });
    const next = advanceToPlayerTurn(haste);
    expectBattleState(next, { playerStatuses: { block: 8, armor: 2 }, flags: { keepBlock: false } });
    expect(advanceToPlayerTurn(next).playerStatuses.block).toBe(4);

    const reserved = play("reserve", { ...manaPool(4, 3) });
    const spentDuringAttack = { ...reserved, mana: 0 };
    const refilled = advanceToPlayerTurn(spentDuringAttack, [], { manaAtTurnEnd: reserved.mana });
    expect(refilled.mana).toBe(5);
    expect(advanceToPlayerTurn(refilled).mana).toBe(3);
  });

  it("draws with zero reserved Mana and grants Armor with zero Block", () => {
    const deck = Array.from({ length: 6 }, (_, index) => makeTestCard({ id: `draw-${index}` }));
    const emptyReserve = play("reserve", { mana: 1, deck });
    expect(emptyReserve.mana).toBe(0);
    const drawn = advanceToPlayerTurn(emptyReserve);
    expect(drawn.mana).toBe(drawn.maxMana);
    expect(drawn.hand).toHaveLength(5);
    expect(drawn.pendingTurnStartEffects).toEqual([]);

    const standFirm = advanceToPlayerTurn(play("stand-firm", { playerStatuses: { block: 0 }, deck }));
    expect(standFirm.playerStatuses.armor).toBe(2);
    expect(standFirm.pendingTurnStartEffects).toEqual([]);
  });

  it("consumes Decoy to Dodge once and only triggers Soothing Balm after Health damage", () => {
    const ready = play("decoy", { activeCompanion: companionLibrary.hedgehog });
    const dodged = resolveEnemyAttackHit(ready, enemyHit, [], { canDodge: true });
    expect(dodged.dodged).toBe(true);
    expect(ready.exhausted).toContainEqual(expect.objectContaining({ id: "decoy" }));
    expect(dodged.state.playerStatuses.thorns).toBe(0);
    expect(resolveEnemyAttackHit(dodged.state, enemyHit, [], { canDodge: true }).dodged).toBe(false);
    expect(dodged.state.flags.decoyCompanion).toBe(false);

    const balm = play("soothing-balm", { playerStatuses: { block: 6 } });
    const blocked = resolveEnemyAttackHit(balm, enemyHit, [], { canDodge: true });
    expect(blocked.state.flags.balmHealing).toBe(3);
    const wounded = resolveEnemyAttackHit(blocked.state, enemyHit, [], { canDodge: true });
    expectBattleState(wounded.state, { playerHealth: 27, flags: { balmHealing: 0 } });
  });

  it("resumes a Rekindle choice and returns the selected discard instance only", () => {
    const first = { ...cardById.fireball!, uid: 4 };
    const second = { ...cardById.fireball!, uid: 9, cost: 0 };
    const pending = play("rekindle", { discard: [first, second], deck: [cardById.slash!], nextCardUid: 10 });
    expect(pending.flags.recoveringDiscard).toBe(true);
    const saved = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(pending))));
    const picked = resolveBattleAction(saved, { kind: "wish", cardId: "fireball", cardUid: 9 }, { rng: never });
    expect(picked.kind).toBe("accepted");
    if (picked.kind !== "accepted") return;
    expect(picked.resolution.state.hand).toContainEqual(expect.objectContaining({ uid: 9, cost: 0 }));
    expect(picked.resolution.state.discard).toContainEqual(expect.objectContaining({ uid: 4 }));
    expect(picked.resolution.state.discard).not.toContainEqual(expect.objectContaining({ uid: 9 }));
    expect(picked.resolution.state.wishOptions).toBeNull();
  });

  it("resumes both choices of doubled Rekindle and pays Mana once", () => {
    const cards = [
      { ...cardById.fireball!, uid: 4 },
      { ...cardById.fireball!, uid: 9, cost: 0 },
    ];
    const cast = resolveBattleAction(
      baseline({
        hand: [{ ...cardById.rekindle!, uid: 3 }],
        discard: cards,
        deck: [cardById.slash!],
        nextCardUid: 10,
        mana: 3,
        flags: { playNextCardTwice: true },
      }),
      { kind: "card", cardId: "rekindle", index: 0 },
      { rng: never },
    );
    expect(cast.kind).toBe("accepted");
    if (cast.kind !== "accepted") return;
    const saved = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(cast.resolution.state)));
    expect(saved.wishOptions?.map((card) => card.uid)).toEqual([4, 9]);
    expect(resolveBattleAction(saved, { kind: "wish", cardId: "fireball" }, { rng: never }).kind).toBe("rejected");
    const first = resolveBattleAction(saved, { kind: "wish", cardId: "fireball", cardUid: 9 }, { rng: never });
    expect(first.kind).toBe("accepted");
    if (first.kind !== "accepted") return;
    expect(first.resolution.state.wishOptions?.map((card) => card.uid)).toEqual([4]);
    const second = resolveBattleAction(
      first.resolution.state,
      { kind: "wish", cardId: "fireball", cardUid: 4 },
      { rng: never },
    );
    expect(second.kind).toBe("accepted");
    if (second.kind !== "accepted") return;
    expect(second.resolution.state.hand.map((card) => card.uid)).toEqual([9, 4]);
    expect(second.resolution.state.mana).toBe(2);
    expect(second.resolution.state.wishOptions).toBeNull();
  });

  it("holds Rekindle's candidates through the reshuffle triggered by Twin Casting", () => {
    const card = { ...cardById.rekindle!, uid: 3 };
    const fireball = { ...cardById.fireball!, cost: 0, uid: 4 };
    const freeze = { ...cardById.frostbolt!, uid: 5 };
    const state = baseline({
      hand: [card],
      discard: [fireball, cardById.slash!],
      deck: [freeze],
      nextCardUid: 10,
      gearEffects: { elementalTwinCasting: 1 },
    });
    const cast = resolveBattleAction(state, { kind: "card", cardId: card.id, index: 0 }, { rng: never });
    expect(cast.kind).toBe("accepted");
    if (cast.kind !== "accepted") return;
    expect(cast.resolution.state.hand.map((drawn) => drawn.id)).toEqual(["frostbolt"]);
    expect(cast.resolution.state.deck.map((drawn) => drawn.id)).toEqual(["slash"]);
    expect(cast.resolution.state.wishOptions?.map(({ uid }) => uid)).toEqual([4]);
    const choice = resolveBattleAction(
      cast.resolution.state,
      { kind: "wish", cardId: "fireball", cardUid: 4 },
      { rng: never },
    );
    expect(choice.kind).toBe("accepted");
    if (choice.kind === "accepted") expect(choice.resolution.state.hand).toContainEqual(fireball);
  });

  it("holds Bladedance's queued Rekindle through turn-start draws and a saved Wish", () => {
    const fireball = { ...cardById.fireball!, uid: 4 };
    const state = baseline({
      deck: [cardById.rekindle!, cardById.slash!],
      discard: [fireball],
      wishOptions: [cardById.block!],
      nextCardUid: 10,
      turnPhase: "enemy",
      flags: { dodgeNextAttack: true },
      gearEffects: { dodgeDrawAndPlay: 1 },
      rng: () => 0,
    });
    const dodged = resolveEnemyAttackHit(state, enemyHit, [], { canDodge: true }).state;
    expect(dodged.queuedDiscardChoices).toEqual([[4]]);
    const drawn = advanceToPlayerTurn(dodged);
    const saved = PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(battleSnapshot(drawn))));
    expect(saved.discard).toContainEqual(fireball);
    expect(saved.hand.map((card) => card.id)).not.toContain("fireball");
    const choice = resolveBattleAction(saved, { kind: "wish", cardId: "block" }, { rng: never });
    expect(choice.kind).toBe("accepted");
    if (choice.kind === "accepted") expect(choice.resolution.state.wishOptions).toEqual([fireball]);
  });

  it("awards Claim Bounty only on its kill and gives Hedgehog the usual Bond tiers", () => {
    expect(play("claim-bounty", { gold: 7, enemyHealth: 3 }).gold).toBe(10);
    expect(play("claim-bounty", { gold: 7, enemyHealth: 4 }).gold).toBe(7);
    expect(companionTierItems.find((item) => item.id === "hedgehog")?.tiers.map(({ cost }) => cost.food)).toEqual([
      10, 20, 30,
    ]);
    const companion = companionLibrary.hedgehog;
    const active = baseline({
      activeCompanion: companion,
      talentEffects: { companionBondLevels: { ...defaultCompanionBondLevels, hedgehog: 2 } },
    });
    const gained = processCompanionTurnStart(active, []);
    expect(gained.playerStatuses.thorns).toBe(3);
    expect(processCompanionTurnStart(gained, []).playerStatuses.thorns).toBe(6);
  });

  it("acknowledges standalone expansion cards without spurious zero feedback and preserves stronger balm", () => {
    const balm = cardById["soothing-balm"]!;
    const resolved = playBattleCardResolved(baseline({ hand: [balm] }), balm.id, 0);
    expect(resolved.combatTexts).not.toContainEqual(expect.objectContaining({ stat: "effect", amount: 0 }));
    expect(resolved.state.flags.balmHealing).toBeGreaterThan(0);

    const stronger = baseline({
      hand: [balm],
      flags: { balmHealing: resolved.state.flags.balmHealing + 5 },
    });
    expect(playBattleCardResolved(stronger, balm.id, 0).state.flags.balmHealing).toBe(
      resolved.state.flags.balmHealing + 5,
    );
  });
});
