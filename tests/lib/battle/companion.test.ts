import { describe, expect, it, vi } from "vitest";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { resolveCardEffectChain } from "@/lib/battle/card-play-effects";
import { processCompanionTurnStart } from "@/lib/battle/companion";
import { getBattleCompanionDamageModifiers } from "@/lib/battle/companion-scaling";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { cardById, companionLibrary, type CompanionId } from "@/lib/game-data";
import { PersistedBattleStateSchema } from "@/lib/validation/save-schemas/persisted-battle-state";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { makeCombatTexts as makeTexts, makeTestCard, patchBattleState } from "../../fixtures/battle";

function wolfBleedRng() {
  let first = true;
  return () => {
    if (first) {
      first = false;
      return 0;
    }
    return 0.99;
  };
}

describe("processCompanionTurnStart", () => {
  it("returns state unchanged when no active companion", () => {
    const state = patchBattleState({ activeCompanion: null });
    const texts = makeTexts();
    const result = processCompanionTurnStart(state, texts);
    expect(result).toBe(state);
    expect(texts).toEqual([]);
  });

  it("returns state unchanged when enemy health is 0", () => {
    const state = patchBattleState({
      enemyHealth: 0,
      activeCompanion: companionLibrary.wolf,
    });
    const texts = makeTexts();
    const result = processCompanionTurnStart(state, texts);
    expect(result).toBe(state);
  });

  it("does not spend or benefit from the first-Burn Boon when Phoenix attacks", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.phoenix,
      trinketEffects: {
        firstBurnDoubled: true,
      },
      flags: {
        firstBurnTrinketDoubledUsed: false,
      },
      enemyHealth: 30,
    });
    const result = processCompanionTurnStart(state, makeTexts());

    expect(result.enemyHealth).toBe(29);

    expect(result.flags.firstBurnTrinketDoubledUsed).toBe(false);
  });

  it("healOnCompanionAttack does not heal above half Health", () => {
    const texts = makeTexts();
    const state = patchBattleState({
      activeCompanion: companionLibrary.phoenix,
      playerHealth: 29,
      playerMaxHealth: 30,
      gearEffects: {
        healOnCompanionAttack: 4,
      },
    });
    const result = processCompanionTurnStart(state, texts);
    expect(result.playerHealth).toBe(29);
    expect(texts.find((t) => t.kind === "heal")).toBeUndefined();
  });

  it("healOnCompanionAttack no-ops when companion has no damage effect", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary["shield-scarab"],
      playerHealth: 10,
      playerMaxHealth: 30,
      gearEffects: {
        healOnCompanionAttack: 4,
      },
    });
    const result = processCompanionTurnStart(state, makeTexts());

    expect(result.playerHealth).toBe(10);
  });

  it("companionLeechChance no-ops on failed roll", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.wolf,
      playerHealth: 10,
      playerMaxHealth: 30,
      talentEffects: {
        companionLeechChance: 50,
      },
      rng: () => 0.99,
    });
    const result = processCompanionTurnStart(state, makeTexts());

    expect(result.playerHealth).toBe(10);
  });

  it("applies both healOnCompanionAttack gear and companionLeechChance talent when both are active", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.phoenix,
      playerHealth: 10,
      playerMaxHealth: 30,
      gearEffects: {
        healOnCompanionAttack: 4,
      },
      talentEffects: {
        companionLeechChance: 100,
      },
    });
    const texts = makeTexts();
    const result = processCompanionTurnStart(state, texts);

    expect(result.playerHealth).toBe(15);
    const healText = texts.find((t) => t.kind === "heal") as { amount?: number } | undefined;
    expect(healText).toBeDefined();
    expect(healText?.amount).toBe(5);
  });

  it("Companion attacks preserve the hero's prepared Critical, Leech, and Opening", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.wolf,
      flags: { nextHitCrit: true, nextHitLeech: true, nextHitPhysicalBonus: 4 },
      playerHealth: 10,
      rng: () => 0.99,
    });
    const result = processCompanionTurnStart(state, makeTexts());
    expect(result.enemyHealth).toBe(29);
    expect(result.playerHealth).toBe(state.playerHealth);
    expect(result.flags).toMatchObject({ nextHitCrit: true, nextHitLeech: true, nextHitPhysicalBonus: 4 });
  });

  it("healOnCompanionAttack heals Fox while Fox deals Stun", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.fox,
      playerHealth: 10,
      playerMaxHealth: 30,
      rng: () => 0.1,
      gearEffects: {
        healOnCompanionAttack: 4,
      },
    });
    const result = processCompanionTurnStart(state, makeTexts());
    expect(result.enemyHealth).toBe(29);
    expect(result.enemyStatuses.stun).toBe(1);
    expect(result.gold).toBe(0);
    expect(result.playerHealth).toBe(14);
  });

  it("Fox can deal Bleed without granting Gold", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.fox,
      playerHealth: 10,
      playerMaxHealth: 30,
      gold: 0,
      rng: () => 0.9,
      gearEffects: {
        healOnCompanionAttack: 4,
      },
    });
    const result = processCompanionTurnStart(state, makeTexts());
    expect(result.enemyHealth).toBe(29);
    expect(result.enemyStatuses.bleed).toBe(1);
    expect(result.gold).toBe(0);
    expect(result.playerHealth).toBe(14);
  });

  it("Takedown stuns when the companion deals damage and the roll succeeds", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.phoenix,
      talentEffects: {
        companionStunChance: 100,
      },
    });
    const result = processCompanionTurnStart(state, makeTexts());
    expect(result.enemyStatuses.stun).toBe(1);
  });

  it("Takedown does not stun when the roll fails", () => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.phoenix,
      talentEffects: {
        companionStunChance: 50,
      },
      rng: () => 0.99,
    });
    const result = processCompanionTurnStart(state, makeTexts());
    expect(result.enemyStatuses.stun).toBe(0);
  });
});

it.each([4, 5])("Mana Moth extra Mana grants extra Mana after refill or Wellspring at %i Mana", (mana) => {
  const state = patchBattleState({ mana, maxMana: 4, activeCompanion: companionLibrary["mana-moth"] });
  const result = processCompanionTurnStart(state, []);
  expect(result.mana).toBe(mana + 1);
  expect(result.maxMana).toBe(4);
});

describe("Companion Bond progression", () => {
  function bondedState(id: CompanionId, level: number) {
    const base = patchBattleState({ activeCompanion: companionLibrary[id] });
    return {
      ...base,
      talentEffects: {
        ...base.talentEffects,
        companionBondLevels: { ...base.talentEffects.companionBondLevels, [id]: level },
      },
    };
  }

  it.each([0, 1, 2, 3])("applies all guaranteed effects at Bond %i", (level) => {
    for (const [id, baseline, status] of [
      ["wolf", 1, "bleed"],
      ["panther", 1, "bleed"],
      ["lizard-scout", 1, "poison"],
      ["frost-whelp", 1, "freeze"],
      ["bear", 1, "stun"],
      ["phoenix", 1, "burn"],
    ] as const) {
      const state = { ...bondedState(id, level), ...(id === "wolf" ? { rng: wolfBleedRng() } : {}) };
      const result = processCompanionTurnStart(state, []);
      expect(result.enemyHealth).toBe(state.enemyHealth - baseline - level);
      expect(result.enemyStatuses[status]).toBe(baseline + level);
      expect(result.playerStatuses.block).toBe(id === "wolf" ? 2 : 0);
      expect(state.enemyStatuses[status]).toBe(0);
    }
    const skeleton = bondedState("skeleton", level);
    expect(processCompanionTurnStart(skeleton, []).enemyHealth).toBe(skeleton.enemyHealth - 1 - level);
    expect(processCompanionTurnStart(bondedState("shield-scarab", level), []).playerStatuses.block).toBe(2 + level);
    expect(processCompanionTurnStart(bondedState("golden-retriever", level), []).gold).toBe(1 + level);
    const pixie = { ...bondedState("pixie", level), playerHealth: 10 };
    expect(processCompanionTurnStart(pixie, []).playerHealth).toBe(11 + level);
    const wisp = { ...bondedState("will-o-wisp", level), playerHealth: 10 };
    wisp.playerStatuses = { ...wisp.playerStatuses, poison: 3 };
    const healed = processCompanionTurnStart(wisp, []);
    expect(healed.playerStatuses.poison).toBe(0);
    expect(healed.playerHealth).toBe(10 + level);
    const fox = bondedState("fox", level);
    const foxResult = processCompanionTurnStart({ ...fox, rng: () => 0.25 }, []);
    expect(foxResult.enemyHealth).toBe(fox.enemyHealth - 1 - level);
    expect(foxResult.gold).toBe(0);
    expect(foxResult.enemyStatuses.stun).toBe(1 + level);
    expect(foxResult.enemyStatuses.bleed).toBe(0);
  });

  it.each([0, 1, 2, 3])("keeps utility baselines and rolls the correct bonus at Bond %i", (level) => {
    for (const id of ["mana-moth", "library-owl"] as const) {
      for (const roll of [Math.max(0, level / 4 - 0.001), level / 4]) {
        const rng = vi.fn(() => roll);
        const state = { ...bondedState(id, level), mana: 4, maxMana: 4, rng, deck: [makeTestCard(), makeTestCard()] };
        const result = processCompanionTurnStart(state, []);
        const amount = 1 + (level > 0 && roll < level / 4 ? 1 : 0);
        expect(id === "mana-moth" ? result.mana - 4 : result.hand.length).toBe(amount);
        expect(result.maxMana).toBe(4);
        expect(rng).toHaveBeenCalledTimes(level === 0 ? 0 : 1);
      }
    }
  });
});

it.each([
  [30, 100, 1],
  [10, 32, 1],
  [9, 32, 2],
])(
  "Predator's Instinct threshold deals %i / %i Health enemies the correctly scaled damage",
  (enemyHealth, enemyMaxHealth, damage) => {
    const state = patchBattleState({
      activeCompanion: companionLibrary.phoenix,
      enemyHealth,
      enemyMaxHealth,
      talentEffects: { companionDoubledVsLowHealth: true },
    });
    expect(processCompanionTurnStart(state, []).enemyHealth).toBe(enemyHealth - damage);
  },
);

it("Companion scaling integration applies every damage bonus once and preserves the prepared next attack", () => {
  const state = patchBattleState({
    activeCompanion: companionLibrary.phoenix,
    enemyHealth: 100,
    enemyMaxHealth: 100,
    maxMana: 4,
    enemyCC: { freezeSkipTurns: 1 },
    flags: { nextHitCrit: true },
    talentEffects: { companionDamage: 2, companionVsFrozenBonus: 4 },
    gearEffects: { companionDamageBonus: 3 },
    trinketEffects: { companionDamageBonus: 2 },
  });
  expect(getBattleCompanionDamageModifiers(state)).toEqual({
    damageBonus: 11,
    damageMultiplier: 1,
  });
  const texts = makeTexts();
  const result = processCompanionTurnStart(state, texts);
  expect(result.enemyHealth).toBe(88);
  expect(result.enemyStatuses.burn).toBe(12);
  expect(result.flags.nextHitCrit).toBe(true);
  expect(texts).toContainEqual(expect.objectContaining({ target: "enemy", kind: "damage", stat: "burn", amount: 12 }));
  expect(state.enemyStatuses.burn).toBe(0);
});

it("Eager Pack acknowledges an ineffective Wisp action after the summon notice", () => {
  const card = cardById["will-o-wisp-companion"]!;
  const state = patchBattleState({ hand: [card], encounterBenefits: ["eager-pack"], rng: () => 0.99 });
  const result = playBattleCardResolved(state, card.id, 0);
  expect(result.state.activeCompanion).toEqual(companionLibrary["will-o-wisp"]);
  expect(result.state.playerStatuses).toEqual(state.playerStatuses);
  expect(result.combatTexts).toMatchObject([
    { target: "player", kind: "notice", stat: "companion", text: "" },
    { target: "player", kind: "notice", stat: "cleanse", text: "Nothing to Cleanse", companionActionId: 1 },
    { target: "player", kind: "notice", stat: "cleanse", text: "Nothing to Cleanse", companionActionId: 2 },
  ]);
});

it("Kinbound rechecks Health after Companion damage and enemy Thorns", () => {
  const state = patchBattleState({
    rng: () => 0.99,
    playerHealth: 16,
    playerMaxHealth: 30,
    activeCompanion: companionLibrary.wolf,
    enemyStatuses: { thorns: 2 },
    gearEffects: { healOnCompanionAttack: 2 },
  });
  const texts = makeTexts();
  const next = processCompanionTurnStart(state, texts);
  expect(next.enemyHealth).toBeLessThan(state.enemyHealth);
  expect(next.playerHealth).toBe(16);
  expect(texts).toContainEqual(expect.objectContaining({ target: "player", kind: "heal", stat: "health", amount: 2 }));
});

it("Kinbound checks low Health before Bone Charm's kill healing", () => {
  const state = patchBattleState({
    activeCompanion: companionLibrary.skeleton,
    playerHealth: 14,
    playerMaxHealth: 30,
    enemyHealth: 1,
    gearEffects: { healOnCompanionAttack: 2 },
    trinketEffects: { boneCharmHealOnKill: 3 },
  });
  const next = processCompanionTurnStart(state, []);
  expect(next.enemyHealth).toBe(0);
  expect(next.playerHealth).toBe(19);
});

it.each(["pack-tactics", "wolf-companion"])(
  "Hunter's Bond limits repeated, resumed and automatic %s plays to one draw each turn",
  (id) => {
    const card = { ...cardById[id]!, uid: 1 };
    const state = patchBattleState({
      hand: [card],
      deck: [makeTestCard({ id: "slash", uid: 10 }), makeTestCard({ id: "block", uid: 11 })],
      enemyHealth: 100,
      enemyMaxHealth: 100,
      mana: 5,
      maxMana: 5,
      activeCompanion: companionLibrary.wolf,
      talentEffects: { drawOnCompanionCard: 1 },
      flags: { playNextCardTwice: true },
      rng: () => 0.99,
    });
    const result = playBattleCardResolved(state, id, 0).state;
    expect(result.hand).toHaveLength(1);
    expect(result.deck).toHaveLength(1);
    expect(state.flags.huntersBondUsedThisTurn).toBe(false);
    const restored = {
      ...PersistedBattleStateSchema.parse(JSON.parse(JSON.stringify(result))),
      rng: () => 0.99,
    };
    const second = playBattleCardResolved({ ...restored, hand: [...restored.hand, { ...card, uid: 2 }] }, id, 1).state;
    expect(second.hand).toHaveLength(1);
    expect(second.deck).toHaveLength(1);
    const automatic = resolveCardEffectChain(second, card, []).state;
    expect(automatic.hand).toHaveLength(1);
    expect(automatic.deck).toHaveLength(1);
    const nextTurn = advanceToPlayerTurn(automatic);
    const refreshed = playBattleCardResolved(
      { ...nextTurn, hand: [card], deck: [makeTestCard({ id: "next-draw" })], discard: [] },
      id,
      0,
    ).state;
    expect(refreshed.hand).toEqual([expect.objectContaining({ id: "next-draw" })]);
    expect(refreshed.deck).toEqual(id === "pack-tactics" ? [card] : []);
    expect(refreshed.discard).toEqual([]);
  },
);

it.each([0, 1])("Wellspring checks the %s Mana left before Mana Moth acts on Dodge", (mana) => {
  const state = patchBattleState({
    rng: () => 0.01,
    mana,
    activeCompanion: companionLibrary["mana-moth"],
    talentEffects: { wellspringKeepMana: 1, companionAttacksOnDodge: true },
  });
  const result = endPlayerTurn(state).state;
  expect(result.playerDodgeCount).toBe(1);
  expect(result.mana).toBe(state.maxMana + mana);
});

it.each([
  ["wolf", 0, 1, 4],
  ["wolf", 0.99, 5, 4],
  ["bear", 0.99, 5, 4],
  ["phoenix", 0.99, 1, 4],
] as const)("Companion %s uses ordinary damage-type Forge permissions (roll %s)", (id, roll, damage, forge) => {
  let rngCalls = 0;
  const state = patchBattleState({
    activeCompanion: companionLibrary[id],
    playerStatuses: { forge: 4 },
    rng: () => (rngCalls++ === 0 ? roll : 0.99),
  });
  const result = processCompanionTurnStart(state, []);
  expect(result.enemyHealth).toBe(state.enemyHealth - damage);
  expect(result.playerStatuses.forge).toBe(forge);
});

it.each([0.01, 0.99])("Companion Forge is preserved on dodged or fully blocked hits (%s)", (roll) => {
  const state = patchBattleState({
    rng: () => roll,
    activeCompanion: companionLibrary.bear,
    playerStatuses: { forge: 4 },
    enemyMitigation: { block: 100 },
  });
  const result = processCompanionTurnStart(state, []);
  expect(result.enemyHealth).toBe(state.enemyHealth);
  expect(result.playerStatuses.forge).toBe(4);
});
