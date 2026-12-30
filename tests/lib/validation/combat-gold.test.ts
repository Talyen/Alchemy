import { expect, it } from "vitest";
import { defaultBattleState } from "@/lib/battle";
import { SaveDataSchema, isCombatGoldOverride } from "@/lib/validation";
import { makeMinimalActiveRunInput } from "../../fixtures/active-run";
import { savedActivityFixture } from "../../fixtures/run-activity";

it("rounds fractional live-combat gold instead of flooring it", () => {
  expect(isCombatGoldOverride(10.9, 11)).toBe(true);
  expect(isCombatGoldOverride(10.9, 10)).toBe(false);
  const result = SaveDataSchema.safeParse({
    gold: 0,
    activeRun: makeMinimalActiveRunInput({
      activity: savedActivityFixture("battle", { battleState: { ...defaultBattleState(), gold: 10.9 } }),
    }),
  });
  expect(result.success, JSON.stringify(result.success ? "" : result.error?.issues)).toBe(true);
  if (result.success) expect(result.data.gold).toBe(11);
});
