import type { BattleCard, BattleCardEffect } from "@/lib/game-data";
import type { BattleState, CombatTextEvent } from "@/lib/battle/types";
import { dealDamageToEnemy } from "@/lib/battle/damage";
import { BASE_PLAYER_MANA } from "@/lib/game-constants";
import { makeTestCard } from "./cards";
import { seededRng, sequenceRng } from "./rng";
import { defaultBattleState } from "@/lib/battle";
import { getEnemyAbilityPressure } from "@/lib/battle/battle-enemy-setup";
import { enemyHealth, playerHealth } from "./battle-resources";

export { makeTestCard, makeTestCardWithId } from "./cards";
export { seededRng } from "./rng";

export function makeCombatTexts(): CombatTextEvent[] {
  return [];
}

export { damage as makeEffect } from "@/lib/game-data/cards/card-effects";

export function makeState(overrides: Parameters<typeof makeTestBattleState>[0] = {}) {
  return makeTestBattleState({ mana: 10, ...overrides });
}

const chanceFailRng = () => 0.99;

export function makeStateWithFailedRolls(overrides: Parameters<typeof makeTestBattleState>[0] = {}) {
  return makeState({ rng: chanceFailRng, ...overrides });
}

export function dealDamage(state: BattleState, card: BattleCard, texts: CombatTextEvent[] = makeCombatTexts()) {
  const effect = card.effects.find(
    (candidate): candidate is Extract<BattleCardEffect, { kind: "damage" }> => candidate.kind === "damage",
  );
  if (!effect) throw new Error("dealDamage fixture: card has no damage effect");
  return dealDamageToEnemy(state, card, effect, texts);
}

const BATTLE_RECORD_FIELDS = [
  "playerStatuses",
  "enemyStatuses",
  "trinketEffects",
  "talentEffects",
  "gearEffects",
  "flags",
  "reactions",
  "uniqueGear",
  "enemyMitigation",
  "playerCC",
  "enemyCC",
  "currentEnemy",
] as const;
type BattleRecordField = (typeof BATTLE_RECORD_FIELDS)[number];

export type BattleStatePatch = Partial<Omit<BattleState, BattleRecordField>> & {
  [K in BattleRecordField]?: Partial<BattleState[K]>;
};

export function withBattleState(base: BattleState, patch: BattleStatePatch): BattleState {
  const state = { ...base, ...patch } as BattleState;
  for (const field of BATTLE_RECORD_FIELDS) {
    if (!Object.hasOwn(patch, field)) continue;
    Object.assign(state, { [field]: { ...base[field], ...patch[field] } });
  }
  return state;
}

export function makeTestBattleState(
  patch: BattleStatePatch = {},
  {
    liveEnemyPressure = false,
    enemyAbilityPressure,
  }: { liveEnemyPressure?: boolean; enemyAbilityPressure?: number } = {},
): BattleState {
  const base = {
    ...defaultBattleState(),
    mana: BASE_PLAYER_MANA,
    maxMana: BASE_PLAYER_MANA,
    rng: seededRng(42),
    appliesFightPacing: false,
  };
  const state = withBattleState(base, patch);
  // Keep the placeholder opponent's reaction thresholds stable across tuning.
  // Explicit opponents and live-scaling tests retain production pressure.
  const fixturePressure =
    enemyAbilityPressure ??
    (!liveEnemyPressure && !patch.currentEnemy?.id && state.currentEnemy.enemyType === "normal" ? 0.95 : undefined);
  if (fixturePressure !== undefined) {
    const multiplier = state.difficultyModifiers.find((modifier) => modifier.kind === "enemy-damage-multiplier");
    state.difficultyModifiers = [
      {
        kind: "enemy-damage-multiplier",
        amount: ((multiplier?.amount ?? 1) * fixturePressure) / getEnemyAbilityPressure(state),
      },
      ...state.difficultyModifiers.filter((modifier) => modifier.kind !== "enemy-damage-multiplier"),
    ];
  }
  return state;
}

export const patchBattleState = makeTestBattleState;

export function incomingPhysical(overrides: Parameters<typeof patchBattleState>[0] = {}) {
  return patchBattleState({
    ...playerHealth(100),
    ...enemyHealth(100),
    rng: sequenceRng(0.01),
    ...overrides,
  });
}

function effectDeck(id: string, title: string, effect: BattleCardEffect, count: number): BattleCard[] {
  return Array.from({ length: count }, (_, index) =>
    makeTestCard({ id: `${id}-${index}`, title, effects: [{ ...effect }] }),
  );
}

export function slashDeck(count: number): BattleCard[] {
  return effectDeck("slash", "Slash", { kind: "damage", damageType: "physical", amount: 6 }, count);
}

/**
 * Shared deterministic battle preset for regression tests.
 * Failing rolls (`rng: () => 0.99`) keep chance branches stable; callers
 * override per-case via `overrides` (an explicit `rng` in overrides wins).
 */
export function regressionBattle(overrides: BattleStatePatch = {}): BattleState {
  return patchBattleState({ rng: () => 0.99, ...overrides });
}
