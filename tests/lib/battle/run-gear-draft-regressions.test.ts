import { expect, it } from "vitest";
import { cardById } from "@/lib/game-data";
import { createStarterDraftChoices } from "@/lib/starter-draft";
import { createSeededRng } from "@/lib/rng";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { regressionBattle, patchBattleState, type BattleStatePatch } from "../../fixtures/battle";
import { playerHealth, enemyHealth } from "../../fixtures/battle-resources";

it("Returning Flight discounts its arrow when Tailwind draws it before turn start", () => {
  const arrow = { ...cardById["fire-arrow"]!, uid: 1 };
  const state = regressionBattle({
    hand: [arrow],
    deck: [],
    nextCardUid: 2,
    flags: { dodgeNextAttack: true },
    gearEffects: { recoverLastArcheryCard: 1 },
    talentEffects: { drawOnDodge: 1 },
    currentEnemy: { traits: [], abilityIds: ["slash", "stab"] },
  });
  const played = playBattleCardResolved(state, arrow.id, 0).state;
  const next = endPlayerTurn(played).state;
  expect(next.hand.map((card) => card.id)).toEqual([arrow.id]);
  expect(playBattleCardResolved(next, arrow.id, 0).state.mana).toBe(next.mana);
});

function purgeHit(id: string, patch: BattleStatePatch) {
  const state = patchBattleState({
    hand: [cardById[id]!],
    ...enemyHealth(80),
    ...playerHealth(20, 40),
    enemyMitigation: { armor: 1 },
    rng: () => 0.21,
    ...patch,
    gearEffects: { attackPurgeOncePerTurn: 1, holyOnPurge: 2, ...patch.gearEffects },
  });
  return playBattleCardResolved(state, id, 0).state;
}

it("Bloodfire cannot Leech from Burn created by Brass Censer during Wardbreaker's Purge", () => {
  const next = purgeHit("serrated-arrowhead", {
    trinketEffects: { brassCenserProcChance: 100 },
    gearEffects: { burnBleedMirrorAndLeech: 1 },
    enemyStatuses: { bleed: 1 },
  });
  expect(next.enemyStatuses.burn).toBeGreaterThan(0);
  expect(next.playerHealth).toBe(20);
});

it("Blood Hunger checks Health before Cinder Skin retaliates against the Purge", () => {
  const patch = { currentEnemy: { traits: [{ id: "cinder-skin", title: "Cinder Skin", description: "" }] } };
  const ordinary = purgeHit("sap-arrow", patch);
  const equipped = purgeHit("sap-arrow", { ...patch, gearEffects: { leechDamageBelowHalfHealthPercent: 25 } });
  expect(equipped.enemyHealth).toBe(ordinary.enemyHealth);
  expect(
    purgeHit("sap-arrow", { ...patch, playerHealth: 19, gearEffects: { leechDamageBelowHalfHealthPercent: 25 } })
      .enemyHealth,
  ).toBeLessThan(ordinary.enemyHealth);
});

function draftSlot(slot: number) {
  return new Set(
    Array.from({ length: 512 }, (_, seed) => createStarterDraftChoices([], createSeededRng(seed))[slot]?.id),
  );
}

it("Wildcard can offer Thorn Volley in the reusable attack slot", () => {
  expect(draftSlot(0)).toContain("thorn-volley");
});

it("Wildcard can offer conditional healing in the reusable defense slot", () => {
  const offered = draftSlot(1);
  expect(offered).toContain("stitch-up");
  expect(offered).toContain("soothing-balm");
});
