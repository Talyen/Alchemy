import { describe, expect, it } from "vitest";
import { cardById, computeTalentEffects } from "@/lib/game-data";
import { applyCardEffects } from "@/lib/battle/effect-handlers";
import { playBattleCardResolved } from "@/lib/battle/card-play";
import { resolveEnemyAttackHit } from "@/lib/battle/enemy-attack-hit";
import { advanceToPlayerTurn } from "@/lib/battle/player-turn-transition";
import { purgeOnePlayerBenefit } from "@/lib/battle/player-purge";
import { selectCombatSound } from "@/features/alchemy/run-loop/battle/combat-sound-selection";
import { getCombatTextLeadingIcon } from "@/features/alchemy/shared/utils/battle";
import type { CombatTextEvent } from "@/lib/battle";
import { withBattleState, regressionBattle } from "../../fixtures/battle";
import { multiplyText, statusText, healText } from "../../fixtures/combat-text";
import { expectCombatText, expectBattleState } from "../../helpers/battle-assertions";
import { enemyHealth, playerHealth, manaPool } from "../../fixtures/battle-resources";

describe("status multiplication and resource feedback", () => {
  it.each([
    { benefit: true, winterborn: false, expected: 14 },
    { benefit: false, winterborn: true, expected: 9 },
  ])(
    "Cold Snap preserves attack-only bonuses and resistance under $benefit/$winterborn modifiers",
    ({ benefit, winterborn, expected }) => {
      const state = regressionBattle({
        ...enemyHealth(100),
        enemyStatuses: { freeze: 5 },
        encounterBenefits: benefit ? ["bitter-cold"] : [],
        currentEnemy: { traits: winterborn ? [{ id: "winterborn", title: "Winterborn", description: "" }] : [] },
      });
      const texts: CombatTextEvent[] = [];
      const next = applyCardEffects(state, cardById["cold-snap"]!, texts);
      expect(next.enemyStatuses.freeze).toBe(expected);
      expect(next.enemyCC.freezeSkipTurns).toBe(0);
      expectCombatText(texts, multiplyText("enemy", "freeze", winterborn ? 3 : 7));
      expect(state.enemyStatuses.freeze).toBe(5);
    },
  );

  it("Cold Snap's multiplication can trigger Freeze and its Block reward while immunity prevents further buildup", () => {
    const state = regressionBattle({
      ...enemyHealth(20),
      enemyStatuses: { freeze: 4 },
      talentEffects: { blockOnFreeze: 3 },
    });
    const next = applyCardEffects(state, cardById["cold-snap"]!, []);
    expect(next.enemyCC.freezeSkipTurns).toBeGreaterThan(0);
    expectBattleState(next, { enemyStatuses: { freeze: 0 }, playerStatuses: { block: 3 } });
    const immune = withBattleState(state, { enemyCC: { cooldown: 2 } });
    const prevented = applyCardEffects(immune, cardById["cold-snap"]!, []);
    expect(prevented.enemyCC).toEqual(immune.enemyCC);
    expectBattleState(prevented, { enemyStatuses: { freeze: 4 }, playerStatuses: { block: 0 } });
  });

  it("Mana Shield leaves Mana for a follow-up attack while showing its Block grant", () => {
    const card = cardById["mana-shield"]!;
    const attack = cardById.slash!;
    const state = regressionBattle({ ...manaPool(4, 5), hand: [card, attack] });
    const result = playBattleCardResolved(state, card.id, 0);
    expectBattleState(result.state, { mana: 3, playerStatuses: { block: 6 } });
    expectCombatText(result.combatTexts, statusText("player", "block", 6));
    const next = playBattleCardResolved(result.state, attack.id, 0).state;
    expect(next.mana).toBe(2);
    expect(next.enemyHealth).toBeLessThan(state.enemyHealth);
  });
});

describe("Block depletion outside enemy hits", () => {
  it.each(["decay", "dodge", "purge"] as const)(
    "Second Wind and Resolute pay matching healing on %s depletion",
    (source) => {
      const state = regressionBattle({
        ...playerHealth(10, 30),
        playerStatuses: { block: 1 },
        talentEffects: computeTalentEffects({ block: ["block-depleted-heal"] }),
        gearEffects: { blockDepletedHeal: 3, dodgeSpendsPreservedBlock: source === "dodge" ? 1 : 0 },
        flags: { dodgeNextAttack: true },
      });
      const texts: CombatTextEvent[] = [];
      const next =
        source === "decay"
          ? advanceToPlayerTurn(state, texts)
          : source === "purge"
            ? purgeOnePlayerBenefit(state, texts).state
            : resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 4 }, texts, {
                canDodge: true,
              }).state;
      expectBattleState(next, { playerStatuses: { block: 0 }, playerHealth: 14 });
      expectCombatText(texts, healText("player", "health", 4));
    },
  );

  it.each(["decay", "dodge", "purge"] as const)("Briarward grants Thorns on %s depletion", (source) => {
    const state = regressionBattle({
      playerStatuses: { block: 1 },
      gearEffects: { thornsOnBlockDepleted: 3, dodgeSpendsPreservedBlock: source === "dodge" ? 1 : 0 },
      flags: { dodgeNextAttack: true },
    });
    const texts: CombatTextEvent[] = [];
    const next =
      source === "decay"
        ? advanceToPlayerTurn(state, texts)
        : source === "purge"
          ? purgeOnePlayerBenefit(state, texts).state
          : resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 4 }, texts, {
              canDodge: true,
            }).state;
    expectBattleState(next, { playerStatuses: { block: 0, thorns: 3 } });
    expectCombatText(texts, statusText("player", "thorns", 3));
  });

  it("partial depletion and Winter's Credit payment cannot pay depletion rewards", () => {
    const card = cardById.frostbolt!;
    const state = regressionBattle({
      hand: [card],
      mana: 0,
      ...playerHealth(10, 30),
      playerStatuses: { block: 3 },
      talentEffects: { blockDepletedHeal: 2 },
      gearEffects: { thornsOnBlockDepleted: 3, blockPaysFreezeMana: 1 },
    });
    const partial = advanceToPlayerTurn(state);
    expectBattleState(partial, { playerStatuses: { block: 2, thorns: 0 }, playerHealth: 10 });
    const paid = playBattleCardResolved(state, card.id, 0).state;
    expectBattleState(paid, { playerStatuses: { block: 0 }, playerHealth: 10 });
    expect(paid.playerStatuses).toMatchObject({ forge: 0, thorns: 0 });
  });

  it("fatal retaliation from depletion healing stops Laughing Guard's counterattack", () => {
    const state = regressionBattle({
      ...playerHealth(1, 30),
      playerStatuses: { block: 1 },
      ...enemyHealth(100),
      roomScalingMultiplier: 4,
      currentEnemy: {
        traits: [
          { id: "blood-countess", title: "Profane Blood", description: "" },
          { id: "cinder-skin", title: "Cinder Skin", description: "" },
        ],
      },
      deathsDoorUsed: true,
      talentEffects: { blockDepletedHeal: 2 },
      gearEffects: { dodgeSpendsPreservedBlock: 1 },
      flags: { dodgeNextAttack: true },
    });
    const next = resolveEnemyAttackHit(state, { kind: "damage", damageType: "physical", amount: 4 }, [], {
      canDodge: true,
    }).state;
    expectBattleState(next, { playerHealth: 0, enemyHealth: 97 });
  });
});

it.each(["stun", "freeze"] as const)(
  "player control immunity feedback explains blocked %s buildup while preserving Health damage",
  (damageType) => {
    const state = regressionBattle({ playerCC: { cooldown: 2 } });
    const texts: CombatTextEvent[] = [];
    const next = resolveEnemyAttackHit(state, { kind: "damage", damageType, amount: 3 }, texts, {
      canDodge: true,
    }).state;
    expect(next.playerHealth).toBe(state.playerHealth - 3);
    expect(next.playerStatuses[damageType]).toBe(0);
    expect(next.playerCC).toEqual(state.playerCC);
    const notice = texts.find((event) => event.kind === "notice" && event.signal === "immune");
    expect(notice).toMatchObject({ target: "player", stat: damageType, signal: "immune" });
    expect(notice && getCombatTextLeadingIcon(notice)).toBeDefined();
    expect(selectCombatSound(notice ? [notice] : [], false)).toBeUndefined();
    const blockedTexts: CombatTextEvent[] = [];
    resolveEnemyAttackHit(
      withBattleState(state, { playerStatuses: { block: 10 } }),
      { kind: "damage", damageType, amount: 3 },
      blockedTexts,
      { canDodge: true },
    );
    expect(blockedTexts.some((event) => event.kind === "notice" && event.signal === "immune")).toBe(false);
  },
);
