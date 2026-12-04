import { expect } from "vitest";
import type { BattleSnapshot, CombatTextEvent } from "@/lib/battle/types";
import type { BattleStatePatch } from "../fixtures/battle";

export function expectBattleState(actual: BattleSnapshot, expected: Omit<BattleStatePatch, "rng" | "observer">) {
  expect(actual).toMatchObject(expected);
}

export function expectCombatText(events: readonly CombatTextEvent[], fields: Partial<CombatTextEvent>) {
  expect(events).toContainEqual(expect.objectContaining(fields));
}
