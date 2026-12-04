import { describe, expect, it } from "vitest";
import {
  gainManaWithCombatText,
  addPlayerStatusWithCombatText,
  applyHealingWithCombatText,
  payKillPayouts,
} from "@/lib/battle/player-rewards";
import { applyEffectByKind } from "@/lib/battle/effect-handlers/registry";
import type { GearEffectManifest } from "@/lib/gear";
import { resolveFollowUpHit } from "@/lib/battle/follow-up-hit-resolution";
import { resolveStunTrigger } from "@/lib/battle/stun-leech-resolution";
import { tryTriggerEnemyFreeze } from "@/lib/battle/damage-status-riders";
import type { BattleState } from "@/lib/battle/types";
import * as cardEffect from "@/lib/game-data/cards/card-effects";
import { defaultTrinketManifest } from "../../fixtures/default-battle-state";
import { withBattleState, makeCombatTexts as makeTexts, makeTestCard, patchBattleState } from "../../fixtures/battle";
import { healText, statusText } from "../../fixtures/combat-text";
import { expectBattleState } from "../../helpers/battle-assertions";
import { playerHealth, enemyHealth, manaPool } from "../../fixtures/battle-resources";

describe("applyHealingWithCombatText", () => {
  it("acknowledges the full heal and only the Block gained from allowed Overflow", () => {
    const state = patchBattleState({
      ...playerHealth(29, 30),
      playerStatuses: { block: 2 },
      talentEffects: { overhealToBlockRatio: 1 },
    });
    const texts = makeTexts();
    const next = applyHealingWithCombatText(state, 10, texts, { allowOverhealBlock: true });
    expectBattleState(next, { playerHealth: 30, playerStatuses: { block: 11 } });
    expect(texts).toEqual([healText("player", "health", 10), statusText("player", "block", 9)]);
    expect(state.playerStatuses.block).toBe(2);
  });

  it("grants Grove's Favor Thorns when Health is actually restored", () => {
    const state = patchBattleState({
      ...playerHealth(10, 30),
      trinketEffects: { grovesFavorThornsOnHealthRestore: 1 },
    });
    const texts = makeTexts();

    const result = applyHealingWithCombatText(state, 5, texts);

    expectBattleState(result, { playerHealth: 15, playerStatuses: { thorns: 1 } });
    expect(texts).toContainEqual(healText("player", "health", 5));
    expect(texts).toContainEqual(statusText("player", "thorns", 1));
  });

  it("does not grant Grove's Favor Thorns or Overflow Block for passive overhealing", () => {
    const state = patchBattleState({
      trinketEffects: { grovesFavorThornsOnHealthRestore: 1 },
      talentEffects: { overhealToBlockRatio: 1 },
    });
    const texts = makeTexts();

    const result = applyHealingWithCombatText(state, 5, texts);

    expect(result.playerHealth).toBe(result.playerMaxHealth);
    expectBattleState(result, { playerStatuses: { block: 0, thorns: 0 } });
    expect(texts).not.toContainEqual(expect.objectContaining({ stat: "thorns" }));
  });

  it("grants Ironwood Buckler Thorns once for each positive Block gain", () => {
    const state = patchBattleState({
      trinketEffects: { ironwoodBucklerThornsOnBlock: 1 },
    });
    const texts = makeTexts();

    const afterFirst = addPlayerStatusWithCombatText(state, "block", 2, texts);
    const result = addPlayerStatusWithCombatText(afterFirst, "block", 4, texts);

    expectBattleState(result, { playerStatuses: { block: 6, thorns: 2 } });
    expect(texts).toContainEqual(statusText("player", "thorns", 2));
  });
});

it("Gold effects scale potion potency and Gear once, with the actual reward in feedback", () => {
  const state = patchBattleState({ gold: 10, gearEffects: { goldGainPercent: 50 } });
  const texts = makeTexts();
  const next = applyEffectByKind(state, makeTestCard(), cardEffect.gainGold(3), 2, texts);
  expect(next.gold).toBe(19);
  expect(texts).toEqual([statusText("player", "gold", 9)]);
});

function ccProcKillState(): BattleState {
  return patchBattleState({
    ...enemyHealth(5, 30),
    ...playerHealth(20, 30),
    gold: 0,
  });
}

function withGear(state: BattleState, gear: Partial<GearEffectManifest>): BattleState {
  return withBattleState(state, { gearEffects: { ...gear } });
}

describe("lethality payouts — every kill path pays the same rewards", () => {
  it("shares Health feedback across defeat rewards and pays only once", () => {
    const base = ccProcKillState();
    const state = {
      ...withGear(base, { healOnKill: 3, goldOnKill: 4 }),
      enemyHealth: 0,
      trinketEffects: defaultTrinketManifest({ boneCharmHealOnKill: 2, grovesFavorThornsOnHealthRestore: 1 }),
    };
    const texts = makeTexts();

    const rewarded = payKillPayouts(state, true, texts);
    expectBattleState(rewarded, { playerHealth: 25, playerStatuses: { thorns: 2 }, gold: 4 });
    expect(texts).toContainEqual(healText("player", "health", 5));
    expect(texts).toContainEqual(statusText("player", "thorns", 2));
    expect(payKillPayouts(rewarded, true, texts)).toBe(rewarded);
  });

  it("thunderstone-on-stun kill pays gear kill rewards and Bone Charm heal", () => {
    const base = ccProcKillState();
    const state = {
      ...base,
      enemyStatuses: { ...base.enemyStatuses, stun: 999 },
      gearEffects: { ...base.gearEffects, healOnKill: 3, goldOnKill: 4 },
      trinketEffects: defaultTrinketManifest({ thunderstoneDamageOnStun: 10, boneCharmHealOnKill: 2 }),
    };
    const texts = makeTexts();
    const result = resolveStunTrigger(state, texts);
    expectBattleState(result, { enemyHealth: 0, playerHealth: 25, gold: 4 });
  });

  it("Frozen Heart freeze-proc kill pays gear kill rewards and Bone Charm heal", () => {
    const base = ccProcKillState();
    const state = {
      ...withGear(base, { goldOnKill: 4 }),
      enemyStatuses: { ...base.enemyStatuses, freeze: 999 },
      trinketEffects: defaultTrinketManifest({ frozenHeartDamage: 10, boneCharmHealOnKill: 2 }),
    };
    const texts = makeTexts();
    const result = tryTriggerEnemyFreeze(state, state, texts);
    expectBattleState(result, { enemyHealth: 0, playerHealth: 22, gold: 4 });
  });

  it("follow-up typed hit kills pay Bone Charm heal alongside gear rewards", () => {
    const state = withGear(ccProcKillState(), { healOnKill: 3 });
    const trinketState = { ...state, trinketEffects: defaultTrinketManifest({ boneCharmHealOnKill: 2 }) };
    const texts = makeTexts();
    const result = resolveFollowUpHit(
      trinketState,
      { source: "player-follow-up", damageType: "physical", amount: 10 },
      texts,
    );
    expectBattleState(result, { enemyHealth: 0, playerHealth: 25 });
  });

  it("does not pay twice when a follow-up path lands after an already-lethal hit", () => {
    const lethal = withGear({ ...ccProcKillState(), enemyHealth: 0 }, { goldOnKill: 4 });
    const texts = makeTexts();

    const afterTypedHit = resolveFollowUpHit(
      lethal,
      { source: "player-follow-up", damageType: "physical", amount: 10 },
      texts,
    );
    expectBattleState(afterTypedHit, { gold: 0, playerHealth: 20 });
  });
});

describe("Arcane Mending from bonus Mana", () => {
  it.each([true, false])("heals per Mana actually gained with combat text enabled: %s", (collectText) => {
    const state = patchBattleState({
      ...manaPool(0, 4),
      playerHealth: 10,
      talentEffects: { healthPerMana: 1 },
    });
    const texts = makeTexts();
    const next = gainManaWithCombatText(state, 3, collectText ? texts : undefined);
    expectBattleState(next, { mana: 3, playerHealth: 13 });
    if (collectText) expect(texts).toContainEqual(healText("player", "health", 3));
    expect(state.playerHealth).toBe(10);
  });

  it("does not heal when Mana is already full", () => {
    const state = patchBattleState({
      ...manaPool(4),
      playerHealth: 10,
      talentEffects: { healthPerMana: 1 },
    });
    expect(gainManaWithCombatText(state, 3, []).playerHealth).toBe(10);
  });
});
