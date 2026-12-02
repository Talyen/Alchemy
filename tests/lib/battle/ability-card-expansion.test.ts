import { describe, expect, it } from "vitest";
import { battleSnapshot, resolveBattleAction } from "@/lib/battle";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { applyEnemyAbility } from "@/lib/battle/enemy-turn-attack";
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
import { normalizePersistedBattleState } from "@/lib/validation/normalize-persisted-battle-state";
import { makeTestCard, patchBattleState, type BattleStatePatch } from "../../fixtures/battle";

const never = () => 0.99;
const enemyHit = { kind: "damage", damageType: "physical", amount: 6 } as const;
const baseline = (patch: BattleStatePatch = {}) =>
  patchBattleState({
    playerHealth: 30,
    playerMaxHealth: 40,
    enemyHealth: 50,
    enemyMaxHealth: 50,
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
    const withoutGold = baseline({ gold: 2, mana: 2, hand: [cardById["coin-offering"]!] });
    expect(playBattleCardResolved(withoutGold, "coin-offering", 0).state).toBe(withoutGold);
    const offered = play("coin-offering", { gold: 4 });
    expect(offered.gold).toBe(1);
    expect(offered.flags.goldSpentOnCards).toBe(3);
    expect(offered.wishOptions).not.toBeNull();
    expect(offered.wishQueue).toHaveLength(1);
    const volley = play("thorn-volley", { playerStatuses: { thorns: 5 }, flags: { playNextCardTwice: true } });
    expect(volley.playerStatuses.thorns).toBe(0);
    expect(volley.enemyHealth).toBe(40);
    const crystal = play("crack-crystal", { maxMana: 2, mana: 2 });
    expect(crystal.maxMana).toBe(1);
    expect(crystal.mana).toBe(4);
  });

  it("keeps delayed hits separate from the next actual enemy attack", () => {
    const armed = play("poison-trap");
    const haste = advanceToPlayerTurn(armed, [], { preserveBlock: true });
    expect(haste.enemyHealth).toBe(50);
    const attack = makeTestCard({ effects: [enemyHit, enemyHit] });
    const sprung = applyEnemyAbility(haste, attack, []);
    expect(sprung.enemyHealth).toBe(47);
    expect(sprung.pendingTurnStartEffects).toEqual([]);
    const fuse = play("slow-fuse");
    expect(fuse.enemyHealth).toBe(50);
    expect(advanceToPlayerTurn(fuse).enemyHealth).toBe(46);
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
    const missed = resolveEnemyAttackHit(
      {
        ...punched,
        flags: { ...punched.flags, dodgeNextAttack: true },
      },
      enemyHit,
      [],
      { canDodge: true },
    );
    expect(missed.state.flags.gutPunchReduction).toBe(2);
    const weakened = resolveEnemyAttackHit(missed.state, enemyHit, [], { canDodge: true });
    expect(weakened.healthDamage).toBe(4);
    const normal = resolveEnemyAttackHit(weakened.state, enemyHit, [], { canDodge: true });
    expect(normal.healthDamage).toBe(6);
  });

  it("resolves Burning and Frozen conditions before the attack", () => {
    expect(play("flash-freeze").enemyHealth).toBe(48);
    expect(play("flash-freeze", { enemyStatuses: { burn: 5 } }).enemyHealth).toBe(46);
    expect(play("ice-pick", { enemyMitigation: { armor: 9 } }).enemyMitigation.armor).toBe(9);
    const frozen = play("ice-pick", { enemyCC: { freezeSkipTurns: 1 }, enemyMitigation: { armor: 9 } });
    expect(frozen.enemyMitigation.armor).toBe(0);
    expect(frozen.enemyHealth).toBeLessThan(50);
  });

  it("lets Decoy grant one Companion action on its Dodge and only heals after Health damage", () => {
    const ready = play("decoy", { activeCompanion: companionLibrary.hedgehog });
    const dodged = resolveEnemyAttackHit(ready, enemyHit, [], { canDodge: true });
    expect(dodged.dodged).toBe(true);
    expect(dodged.state.playerStatuses.thorns).toBe(2);
    expect(dodged.state.flags.decoyCompanion).toBe(false);

    const balm = play("soothing-balm", { playerStatuses: { block: 6 } });
    const blocked = resolveEnemyAttackHit(balm, enemyHit, [], { canDodge: true });
    expect(blocked.state.flags.balmHealing).toBe(3);
    const wounded = resolveEnemyAttackHit(blocked.state, enemyHit, [], { canDodge: true });
    expect(wounded.state.playerHealth).toBe(27);
    expect(wounded.state.flags.balmHealing).toBe(0);
  });

  it("resumes a Rekindle choice and returns the selected discard instance only", () => {
    const first = { ...cardById.fireball!, uid: 4 };
    const second = { ...cardById.fireball!, uid: 9, cost: 0 };
    const pending = play("rekindle", { discard: [first, second], deck: [cardById.slash!], nextCardUid: 10 });
    expect(pending.flags.recoveringDiscard).toBe(true);
    const saved = normalizePersistedBattleState(JSON.parse(JSON.stringify(battleSnapshot(pending))));
    const picked = resolveBattleAction(saved, { kind: "wish", cardId: "fireball", cardUid: 9 }, { rng: never });
    expect(picked.kind).toBe("accepted");
    if (picked.kind !== "accepted") return;
    expect(picked.resolution.state.hand).toContainEqual(expect.objectContaining({ uid: 9, cost: 0 }));
    expect(picked.resolution.state.discard).toContainEqual(expect.objectContaining({ uid: 4 }));
    expect(picked.resolution.state.discard).not.toContainEqual(expect.objectContaining({ uid: 9 }));
    expect(picked.resolution.state.wishOptions).toBeNull();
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
    expect(gained.playerStatuses.thorns).toBe(4);
    expect(processCompanionTurnStart(gained, []).playerStatuses.thorns).toBe(4);
  });
});
