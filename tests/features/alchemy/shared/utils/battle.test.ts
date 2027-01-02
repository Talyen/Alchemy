import { describe, expect, it } from "vitest";
import { applyCardEffects, createBattleState } from "@/lib/battle";
import {
  getPlayerStatusChips,
  getEnemyStatusChips,
  getCombatImpactVisual,
  getCombatTextAccessibleLabel,
} from "@/features/alchemy/shared/utils/battle";
import { cardById, enemyBestiary, keywordDefinitions } from "@/lib/game-data";
import { augmentDefinitions } from "@/features/alchemy/shared/augment-definitions";
import { endPlayerTurn } from "@/lib/battle/enemy-turn";
import { makeTestCard } from "../../../../fixtures/battle";

const skeleton = enemyBestiary.find((enemy) => enemy.id === "skeleton")!;

function makeProductionBattleState() {
  return createBattleState({ runDeck: [makeTestCard()], currentEnemy: skeleton, rng: () => 0.5 });
}

describe("getPlayerStatusChips", () => {
  it("labels the Leech prepared by Predator's Focus with its card name", () => {
    const card = cardById["predators-focus"]!;
    const state = applyCardEffects(makeProductionBattleState(), card, []);
    expect(getPlayerStatusChips(state)).toContainEqual({ id: "nextHitLeech", value: 1, hideValue: true });
    expect(augmentDefinitions.nextHitLeech.label).toBe(card.title);
    expect(augmentDefinitions.nextHitCrit.label).toBe("Critical Hit");
  });
  it("surfaces armed CombatFlags as badge-less buff chips", () => {
    const state = makeProductionBattleState();
    state.flags.playNextCardTwice = true;
    state.flags.nextHitCrit = true;
    state.flags.nextHitLeech = true;
    state.flags.nextHitPhysicalBonus = 4;
    state.flags.nextPhysicalDealsBleed = true;
    state.flags.nextArcheryCardFree = true;
    state.flags.nextHolyCardFree = true;
    state.flags.hawkEyeReady = true;
    expect(getPlayerStatusChips(state)).toEqual([
      { id: "hawkEyeReady", value: 1, hideValue: true },
      { id: "playNextCardTwice", value: 1, hideValue: true },
      { id: "nextHitCrit", value: 1, hideValue: true },
      { id: "nextHitLeech", value: 1, hideValue: true },
      { id: "nextHitPhysicalBonus", value: 4 },
      { id: "nextPhysicalDealsBleed", value: 1, hideValue: true },
      { id: "nextArcheryCardFree", value: 1, hideValue: true },
      { id: "nextHolyCardFree", value: 1, hideValue: true },
    ]);
    state.flags.nextHitPhysicalBonus = -1;
    expect(getPlayerStatusChips(state).some((chip) => chip.id === "nextHitPhysicalBonus")).toBe(false);
  });

  it("counts mixed pending pulses as a hero Echo chip", () => {
    const state = makeProductionBattleState();
    state.pendingTurnStartEffects = [
      {
        remainingTurns: 1,
        effects: [
          { kind: "player-status", status: "block", amount: 4 },
          { kind: "damage", damageType: "holy", amount: 4 },
        ],
      },
      { remainingTurns: 1, effects: [] },
      { remainingTurns: 1, effects: [{ kind: "damage", damageType: "freeze", amount: 2 }] },
    ];
    expect(getPlayerStatusChips(state)).toEqual([{ id: "echo", value: 1 }]);
    expect(getEnemyStatusChips(state)).toEqual([{ id: "pending-freeze", value: 2 }]);
  });

  it("orders armed chips after buffs and before harmful build-ups", () => {
    const state = makeProductionBattleState();
    state.playerStatuses.block = 10;
    state.playerStatuses.burn = 3;
    state.flags.nextHitCrit = true;
    expect(getPlayerStatusChips(state)).toEqual([
      { id: "block", value: 10 },
      { id: "nextHitCrit", value: 1, hideValue: true },
      { id: "burn", value: 3 },
    ]);
  });

  it("surfaces the player's CC immunity cooldown only after active CC ends", () => {
    const state = makeProductionBattleState();
    state.playerCC.cooldown = 2;
    expect(getPlayerStatusChips(state)).toEqual([{ id: "ccImmunity", value: 2, hideValue: true }]);
  });

  it("surfaces Stunned and Frozen chips while skip turns are active", () => {
    const state = makeProductionBattleState();
    state.playerCC.stunSkipTurns = 1;
    state.playerCC.freezeSkipTurns = 1;
    expect(getPlayerStatusChips(state)).toEqual([
      { id: "stunned", value: 1, hideValue: true },
      { id: "frozen", value: 1, hideValue: true },
    ]);
  });

  it("prefers active CC chips over immunity and buildup stacks", () => {
    const state = makeProductionBattleState();
    state.playerCC.stunSkipTurns = 1;
    state.playerCC.cooldown = 2;
    state.playerStatuses.stun = 8;
    expect(getPlayerStatusChips(state)).toEqual([{ id: "stunned", value: 1, hideValue: true }]);
  });

  it("surfaces Phoenix Feather as a badge-less binary effect", () => {
    const state = makeProductionBattleState();
    state.playerStatuses.phoenixFeather = 1;
    expect(getPlayerStatusChips(state)).toEqual([{ id: "phoenixFeather", value: 1, hideValue: true }]);
  });
});

describe("getEnemyStatusChips", () => {
  it("keeps Stoke the Forge visible after an enemy attack", () => {
    const golem = enemyBestiary.find((enemy) => enemy.id === "forge-golem")!;
    const initial = createBattleState({ runDeck: [makeTestCard()], currentEnemy: golem, rng: () => 0.99 });
    const result = endPlayerTurn({ ...initial, turn: 2, lastEnemyAbilityId: "molten-bulwark" });
    expect(getEnemyStatusChips(result.state)).toContainEqual({
      id: "forge",
      value: 1,
    });
  });

  it("orders actual enemy defenses and harmful statuses while hiding internal Leech credit", () => {
    const state = makeProductionBattleState();
    state.enemyMitigation.block = 5;
    state.enemyStatuses.thorns = 1;
    state.enemyStatuses.bleed = 2;
    state.enemyStatuses.onAttackBleed = 3;
    state.pendingBleedLeechHealing = 4;
    expect(getEnemyStatusChips(state)).toMatchObject([
      { id: "block", value: 5 },
      { id: "bleed", value: 2 },
      { id: "thorns", value: 1 },
      { id: "onAttackBleed", value: 3 },
    ]);
  });

  it("explains only the reactions each enemy status can still set up", () => {
    const state = makeProductionBattleState();
    state.enemyMaxHealth = 60;
    state.enemyStatuses.poison = 1;
    state.enemyStatuses.burn = 1;
    state.enemyCC = { ...state.enemyCC, freezeSkipTurns: 1, stunSkipTurns: 1 };
    state.reactions = { ...state.reactions, shatterDamage: 8, ruptureDamage: 0, naturalPoisonDamage: 40 };
    const chips = getEnemyStatusChips(state);
    expect(chips.find((chip) => chip.id === "poison")?.reactions).toEqual([
      { id: "toxicShock", bonus: 8, setup: 3 },
      // A quarter of the Health lost to Poison ticks, not the control bonus.
      { id: "venomflash", bonus: 10, setup: 5 },
    ]);
    expect(chips.find((chip) => chip.id === "burn")?.reactions).toEqual([
      { id: "frostfire", bonus: 8, setup: 3 },
      { id: "bloodboil", bonus: 8, setup: 5 },
    ]);
    expect(chips.find((chip) => chip.id === "frozen")?.reactions).toMatchObject([{ id: "shatter", bonus: 8 }]);
    expect(chips.find((chip) => chip.id === "stunned")?.reactions).toBeUndefined();
  });

  it("separates Poison Trap from Poison damage due at the start of the hero's turn", () => {
    const state = makeProductionBattleState();
    state.pendingTurnStartEffects = [
      { remainingTurns: 1, effects: [{ kind: "damage", damageType: "poison", amount: 2 }] },
    ];
    const armed = applyCardEffects(state, cardById["poison-trap"]!, []);
    expect(getEnemyStatusChips(armed)).toEqual([
      { id: "pending-poison", value: 2 },
      { id: "poisonTrap", value: 3 },
    ]);
  });

  it("surfaces purely-offensive pending pulses as incoming damage chips", () => {
    const state = makeProductionBattleState();
    state.pendingTurnStartEffects = [
      { remainingTurns: 1, effects: [{ kind: "damage", damageType: "freeze", amount: 2 }] },
      { remainingTurns: 1, effects: [{ kind: "damage", damageType: "stun", amount: 2 }] },
      { remainingTurns: 1, effects: [{ kind: "damage", damageType: "freeze", amount: 3 }] },
    ];
    const chips = getEnemyStatusChips(state);
    expect(chips).toEqual([
      { id: "pending-stun", value: 2 },
      { id: "pending-freeze", value: 5 },
    ]);
  });

  it("surfaces the enemy's CC immunity cooldown only after active CC ends", () => {
    const state = makeProductionBattleState();
    state.enemyStatuses.stun = 1;
    state.enemyCC.cooldown = 2;
    expect(getEnemyStatusChips(state)).toEqual([{ id: "ccImmunity", value: 2, hideValue: true }]);
  });

  it("surfaces enemy Stunned chip while skip turns are active", () => {
    const state = makeProductionBattleState();
    state.enemyCC.stunSkipTurns = 1;
    state.enemyCC.cooldown = 2;
    expect(getEnemyStatusChips(state)).toEqual([{ id: "stunned", value: 1, hideValue: true }]);
  });
});

describe("Stun and Freeze buildup", () => {
  it("fills against the Health each side is judged by", () => {
    const state = makeProductionBattleState();
    Object.assign(state, { enemyHealth: 40, enemyMaxHealth: 80, playerHealth: 10, playerMaxHealth: 30 });
    state.enemyStatuses.stun = 5;
    state.playerStatuses.freeze = 3;
    expect(getEnemyStatusChips(state)).toMatchObject([{ id: "stun", value: 5, buildup: 0.25 }]);
    expect(getPlayerStatusChips(state)).toMatchObject([{ id: "freeze", value: 3, buildup: 0.2 }]);
    state.enemyStatuses.stun = 90;
    expect(getEnemyStatusChips(state)[0]?.buildup).toBe(1);
  });

  it("leaves other statuses without a ring", () => {
    const state = makeProductionBattleState();
    state.enemyStatuses.burn = 4;
    expect(getEnemyStatusChips(state)[0]?.buildup).toBeUndefined();
  });
});

describe("getCombatImpactVisual", () => {
  it.each(["physical", "burn", "freeze"] as const)("uses the %s keyword palette for damage", (stat) => {
    expect(getCombatImpactVisual({ target: "enemy", kind: "damage", stat, amount: 5 })).toEqual({
      colors: keywordDefinitions[stat].shineColors,
      healthLost: true,
      amount: 5,
      periodic: false,
    });
  });

  it("uses Block blue without marking Health loss", () => {
    expect(getCombatImpactVisual({ target: "player", kind: "damage", stat: "block", amount: 5 })).toEqual({
      colors: keywordDefinitions.block.shineColors,
      healthLost: false,
      amount: 5,
      periodic: false,
    });
  });

  it.each([
    { target: "player", kind: "heal", stat: "health", amount: 5 },
    { target: "player", kind: "status", stat: "block", amount: 5 },
    { target: "player", kind: "damage", stat: "mana", amount: 2 },
    { target: "player", kind: "notice", stat: "dodge", text: "Dodge" },
  ] as const)("does not create an impact for $kind $stat text", (event) => {
    expect(getCombatImpactVisual(event)).toBeNull();
  });
});

it("identifies named Gear preparations while preserving generic preparation labels", () => {
  const event = {
    id: "ready",
    displayText: "",
    target: "player" as const,
    kind: "notice" as const,
    stat: "playNextCardTwice" as const,
    signal: "prepared" as const,
    text: "Everkeen Ready",
  };
  expect(getCombatTextAccessibleLabel(event)).toBe("Everkeen Ready");
  expect(getCombatTextAccessibleLabel({ ...event, stat: "poison", text: "Viper’s Courtesy Ready" })).toBe(
    "Viper’s Courtesy Ready",
  );
  expect(getCombatTextAccessibleLabel({ ...event, text: "" })).toBe("Shadowstep prepared");
});
