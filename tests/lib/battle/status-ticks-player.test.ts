import { describe, expect, it } from "vitest";
import { applyCardEffects } from "@/lib/battle/effect-handlers";
import { applyDodgeTalentStatuses } from "@/lib/battle/dodge-talent-rewards";
import { tickPlayerStatuses } from "@/lib/battle/status-ticks";
import { resolvePlayerCrowdControlTriggers } from "@/lib/battle/status-cc";
import { addPlayerStatus } from "@/lib/battle/status-state";
import { defaultPlayerStatusValues, defaultCcState } from "../../fixtures/default-battle-state";
import {
  withBattleState,
  regressionBattle,
  makeCombatTexts as makeTexts,
  patchBattleState,
} from "../../fixtures/battle";
import { damageText } from "../../fixtures/combat-text";
import { expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth } from "../../fixtures/battle-resources";
import { makeEffectCard } from "../../fixtures/cards";

describe("tickPlayerStatuses", () => {
  it("combines Burn reductions before Armor and decays Armor only after Health loss", () => {
    const state = patchBattleState({
      playerStatuses: { burn: 10, block: 5, armor: 3 },
      talentEffects: { receiveHalfBurnDamage: true, armorMitigatesBurn: true },
    });
    const texts = makeTexts();
    const next = tickPlayerStatuses(state, texts);
    expect(next.playerHealth).toBe(26);
    expect(next.playerStatuses).toMatchObject({ burn: 5, armor: 2, block: 5 });
    expect(texts).toContainEqual(damageText("player", "burn", 4, { periodic: true }));
    expect(state.playerStatuses).toMatchObject({ burn: 10, armor: 3 });
  });

  it("keeps Armor and suppresses damage feedback when mitigation absorbs the whole Burn tick", () => {
    const state = patchBattleState({
      playerStatuses: { burn: 1, block: 5, armor: 3 },
      talentEffects: { armorMitigatesBurn: true },
    });
    const texts = makeTexts();
    const next = tickPlayerStatuses(state, texts);
    expect(next.playerHealth).toBe(30);
    expect(next.playerStatuses).toMatchObject({ burn: 0, armor: 3, block: 5 });
    expect(texts.filter((text) => text.kind === "damage")).toEqual([]);
    const unblocked = tickPlayerStatuses(withBattleState(state, { playerStatuses: { block: 0, armor: 0 } }), []);
    expect(unblocked.playerHealth).toBe(29);
  });

  it.each([
    ["poison", 5, 4],
    ["bleed", 7, 0],
  ] as const)("deals periodic %s damage and decays its stacks", (stat, amount, remaining) => {
    const state = patchBattleState({ playerStatuses: { [stat]: amount } });
    const texts = makeTexts();
    const next = tickPlayerStatuses(state, texts);
    expect(next.playerHealth).toBe(30 - amount);
    expect(next.playerStatuses[stat]).toBe(remaining);
    expect(texts).toContainEqual(damageText("player", stat, amount, { periodic: true }));
  });

  it("receiveHalfPoisonDamage halves poison damage", () => {
    const state = patchBattleState({
      playerStatuses: { poison: 8 },
      talentEffects: { receiveHalfPoisonDamage: true },
    });
    const texts = makeTexts();
    const next = tickPlayerStatuses(state, texts);
    expect(next.playerHealth).toBe(26);
    expect(texts).toContainEqual(damageText("player", "poison", 4, { periodic: true }));
  });

  it.each(["burn", "bleed"] as const)("receiveHalf%sDamage applies resists before armor", (status) => {
    const state = patchBattleState({
      playerStatuses: { [status]: 10, armor: 3 },
      talentEffects: {
        [`receiveHalf${status === "burn" ? "Burn" : "Bleed"}Damage`]: true,
        [`armorMitigates${status === "burn" ? "Burn" : "Bleed"}`]: true,
      },
    });
    const texts = makeTexts();

    const next = tickPlayerStatuses(state, texts);
    const damage = status === "burn" ? 4 : 2;
    expect(next.playerHealth).toBe(30 - damage);
    expect(texts).toContainEqual(damageText("player", status, damage, { periodic: true }));
  });
});

describe("resolvePlayerCrowdControlTriggers", () => {
  it.each([
    ["stun", 20, "stunSkipTurns", "Stunned"],
    ["freeze", 30, "freezeSkipTurns", "Frozen"],
  ] as const)("clears %s buildup and skips a turn above its threshold", (stat, amount, skip, text) => {
    const state = patchBattleState({ playerStatuses: { [stat]: amount } });
    const texts = makeTexts();
    const next = resolvePlayerCrowdControlTriggers(state, texts);
    expect(next.playerHealth).toBe(30);
    expect(next.playerStatuses[stat]).toBe(0);
    expect(next.playerCC[skip]).toBe(1);
    expect(texts).toContainEqual({ target: "player", kind: "notice", stat, text });
  });

  it("does not apply offensive stun talents to player stun triggers", () => {
    const state = patchBattleState({
      playerStatuses: { stun: 14 },
      talentEffects: { stunThresholdReduction: 0.25, stunDurationExtension: 2 },
    });
    const next = resolvePlayerCrowdControlTriggers(state, makeTexts());
    expectBattleState(next, { playerCC: { stunSkipTurns: 0 }, playerStatuses: { stun: 14 } });
  });

  it("does not apply offensive freeze duration bonuses to player freeze triggers", () => {
    const state = patchBattleState({
      playerStatuses: { freeze: 30 },
      trinketEffects: { freezeDurationExtension: 2 },
    });
    const next = resolvePlayerCrowdControlTriggers(state, makeTexts());
    expect(next.playerCC.freezeSkipTurns).toBe(1);
  });

  it("CC immunity suppresses second stun trigger within cooldown", () => {
    const state = patchBattleState({
      playerStatuses: { stun: 20 },
    });
    const texts = makeTexts();
    const afterFirst = resolvePlayerCrowdControlTriggers(state, texts);
    expectBattleState(afterFirst, { playerCC: { stunSkipTurns: 1, cooldown: 0 } });
    expect(texts).toContainEqual({ target: "player", kind: "notice", stat: "stun", text: "Stunned" });

    const immuneState = {
      ...afterFirst,
      playerCC: defaultCcState({ ...afterFirst.playerCC, stunSkipTurns: 0, cooldown: 2 }),
      playerStatuses: defaultPlayerStatusValues({ stun: 20 }),
    };
    const texts2 = makeTexts();
    const afterSecond = resolvePlayerCrowdControlTriggers(immuneState, texts2);
    expectBattleState(afterSecond, { playerCC: { stunSkipTurns: 0 }, playerStatuses: { stun: 0 } });
    expect(texts2).not.toContainEqual({ target: "player", kind: "notice", stat: "stun", text: "Stunned" });
  });
});

describe("tickPlayerStatuses ordering", () => {
  it("settles Burn, Poison, then Bleed", () => {
    const state = patchBattleState({
      ...playerHealth(50),
      playerStatuses: { burn: 8, poison: 4, bleed: 5 },
    });
    const texts = makeTexts();
    const next = tickPlayerStatuses(state, texts);

    expectBattleState(next, { playerHealth: 33, playerStatuses: { burn: 4, poison: 3, bleed: 0 } });
    expect(texts.filter((text) => text.kind === "damage" && text.target === "player").map((text) => text.stat)).toEqual(
      ["burn", "poison", "bleed"],
    );
  });

  it.each(["burn", "poison"] as const)("stops remaining player DoTs after lethal %s", (lethal) => {
    const state = patchBattleState({
      playerHealth: 5,
      deathsDoorUsed: true,
      playerStatuses: { burn: lethal === "burn" ? 10 : 0, poison: 10, bleed: 10 },
    });
    const texts = makeTexts();
    const next = tickPlayerStatuses(state, texts);

    expect(next.playerHealth).toBe(0);
    expect(next.playerStatuses.poison).toBe(lethal === "burn" ? 10 : 8);
    expect(next.playerStatuses.bleed).toBe(10);
    expect(texts).toContainEqual(damageText("player", lethal, 5, { periodic: true }));
    if (lethal === "burn") expect(texts.some((entry) => entry.stat === "poison")).toBe(false);
    expect(texts.some((entry) => entry.stat === "bleed")).toBe(false);
  });
});

describe("cleansed Bleed Leech", () => {
  it("partial Clean Getaway removal caps pending Leech before fresh Bleed is added", () => {
    const state = patchBattleState({
      playerMaxHealth: 40,
      ...enemyHealth(10, 40),
      playerStatuses: { bleed: 4 },
      pendingEnemyBleedLeechHealing: 4,
      talentEffects: { cleanseStacksOnDodge: 2 },
    });
    const cleansed = applyDodgeTalentStatuses(state, []);
    const ticked = tickPlayerStatuses(addPlayerStatus(cleansed, "bleed", 4), []);
    expectBattleState(ticked, { playerHealth: 24, enemyHealth: 11 });
  });

  it.each(["cleanse", "specific", "dodge", "subtract"] as const)(
    "%s removes the enemy's claim on cleansed Bleed before fresh Bleed arrives",
    (source) => {
      const state = regressionBattle({
        playerMaxHealth: 40,
        ...enemyHealth(10, 40),
        playerStatuses: { bleed: 4 },
        pendingEnemyBleedLeechHealing: 4,
        talentEffects: { cleanseStacksOnDodge: 4 },
      });
      const cleansed =
        source === "subtract"
          ? addPlayerStatus(state, "bleed", -4)
          : source === "dodge"
            ? applyDodgeTalentStatuses(state, [])
            : applyCardEffects(
                state,
                makeEffectCard(
                  source === "cleanse"
                    ? { kind: "remove-harmful-status", amount: 1 }
                    : { kind: "remove-player-status", status: "bleed" },
                ),
                [],
              );
      expect(cleansed.playerStatuses.bleed).toBe(0);
      const ticked = tickPlayerStatuses(addPlayerStatus(cleansed, "bleed", 4), []);
      expect(ticked.enemyHealth).toBe(cleansed.enemyHealth);
      expect(ticked.playerHealth).toBe(cleansed.playerHealth - 4);
      expect(state.pendingEnemyBleedLeechHealing).toBe(4);
    },
  );

  it("Emberwake retaliation resolves between player status ticks", () => {
    const state = regressionBattle({
      playerHealth: 2,
      enemyHealth: 2,
      playerStatuses: { burn: 3, poison: 3 },
      gearEffects: { burnOnDeathsDoorEntry: 4 },
    });
    const next = tickPlayerStatuses(state, []);
    expectBattleState(next, { enemyHealth: 0, playerStatuses: { poison: 3 } });
  });

  it("pending enemy Bleed Leech survives Phoenix Feather recovery", () => {
    const state = patchBattleState({
      ...playerHealth(1, 40),
      playerStatuses: { bleed: 3, phoenixFeather: 1 },
      pendingEnemyBleedLeechHealing: 3,
      ...enemyHealth(20, 40),
    });
    const result = tickPlayerStatuses(state, []);
    expectBattleState(result, {
      playerStatuses: { phoenixFeather: 0 },
      enemyHealth: 21,
      pendingEnemyBleedLeechHealing: 0,
    });
  });
});
