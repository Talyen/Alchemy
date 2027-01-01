// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShieldImpact } from "@/features/alchemy/run-loop/battle/presentation/ui/shield-impact";
import type { CombatImpactCue } from "@/features/alchemy/shared/types";
import { playBattleEvent } from "@/lib/audio";

vi.mock("@/lib/audio", () => ({ playBattleEvent: vi.fn() }));
vi.mock("@/lib/animation/effect-stage", () => ({
  warmEffect: () => Promise.resolve(),
  createEffectStage: () => null,
}));

const hit = (healthLost: boolean): CombatImpactCue => ({
  sequence: 1,
  amount: 5,
  colors: ["#fff"],
  healthLost,
  periodic: false,
  recoil: true,
});

const shield = (block: number, cue: CombatImpactCue | null) => (
  <ShieldImpact cue={cue} block={block} maxHealth={30} side="enemy" />
);
const played = () => vi.mocked(playBattleEvent).mock.calls.map(([event]) => event);

describe("ShieldImpact", () => {
  beforeEach(() => vi.mocked(playBattleEvent).mockClear());
  afterEach(cleanup);

  it("holds while Block remains", () => {
    const { rerender } = render(shield(9, null));
    rerender(shield(4, hit(false)));
    expect(played()).toEqual(["blockAbsorb"]);
  });

  it.each([
    ["before", shield(0, null)],
    ["after", shield(2, hit(true))],
  ])("breaks once when Block runs out just %s the hit arrives", (_order, between) => {
    const { rerender } = render(shield(2, null));
    rerender(between);
    rerender(shield(0, hit(true)));
    rerender(shield(0, hit(true)));
    expect(played()).toEqual(["blockBreak"]);
  });

  it("stays quiet when Block expires without a hit, or a hit meets none", () => {
    const { rerender } = render(shield(2, null));
    rerender(shield(0, null));
    expect(played()).toEqual([]);
    cleanup();
    render(shield(0, null)).rerender(shield(0, hit(true)));
    expect(played()).toEqual([]);
  });
});
