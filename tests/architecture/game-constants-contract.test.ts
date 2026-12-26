import { describe, expect, it } from "vitest";
import * as gameConstants from "@/lib/game-constants";
import { ENEMY_STATUS_DISPLAY_ORDER, PLAYER_STATUS_DISPLAY_ORDER } from "@/lib/game-data";
import { defaultBattleState } from "@/lib/battle/battle-setup-defaults";

describe("game constants naming and unit contracts", () => {
  it("disallows deprecated bare _CHANCE exports and keeps fraction/percent bounds valid", () => {
    for (const [name, value] of Object.entries(gameConstants)) {
      expect(name.endsWith("_CHANCE"), `${name} should use _FRACTION or _PERCENT instead of _CHANCE`).toBe(false);
      if (typeof value !== "number") continue;
      if (name.endsWith("_FRACTION")) {
        expect(value, `${name} must be a 0-1 fraction`).toBeGreaterThanOrEqual(0);
        expect(value, `${name} must be a 0-1 fraction`).toBeLessThanOrEqual(1);
      }
      if (name.endsWith("_PERCENT") || name.endsWith("_PCT")) {
        expect(value, `${name} must be a 0-100 percent`).toBeGreaterThanOrEqual(0);
        expect(value, `${name} must be a 0-100 percent`).toBeLessThanOrEqual(100);
      }
    }
  });
});

describe("battle status default state completeness", () => {
  it("matches defaultBattleState() status keys with the canonical display orders", () => {
    const state = defaultBattleState();
    expect(Object.keys(state.playerStatuses).sort()).toEqual([...PLAYER_STATUS_DISPLAY_ORDER].sort());
    expect(Object.keys(state.enemyStatuses).sort()).toEqual([...ENEMY_STATUS_DISPLAY_ORDER].sort());
  });
});
