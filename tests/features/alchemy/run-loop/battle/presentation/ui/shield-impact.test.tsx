// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShieldImpact } from "@/features/alchemy/run-loop/battle/presentation/ui/shield-impact";
import type { CombatImpactCue } from "@/features/alchemy/shared/types";
import { playBattleEvent } from "@/lib/audio";

vi.mock("@/lib/audio", () => ({ playBattleEvent: vi.fn() }));
const reducedMotion = vi.hoisted(() => ({ on: false }));
vi.mock("@/components/ui/use-reduced-motion-preference", () => ({
  useReducedMotionPreference: () => reducedMotion.on,
}));
const stages = vi.hoisted(() => ({ create: vi.fn(), dispose: vi.fn() }));
vi.mock("@/lib/animation/effect-stage", () => ({
  warmEffect: () => Promise.resolve(),
  createEffectStage: stages.create,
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
  beforeEach(() => {
    vi.clearAllMocks();
    stages.create.mockReturnValue(null);
  });
  afterEach(() => {
    cleanup();
    reducedMotion.on = false;
    vi.restoreAllMocks();
  });

  it("holds while Block remains", () => {
    const { rerender } = render(shield(9, null));
    rerender(shield(4, hit(false)));
    expect(played()).toEqual(["blockAbsorb"]);
    // The last point fading at the turn change is not the hit breaking through.
    rerender(shield(0, hit(false)));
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

  it("keeps its sounds with reduced motion", () => {
    reducedMotion.on = true;
    const { rerender } = render(shield(2, null));
    rerender(shield(0, hit(true)));
    expect(played()).toEqual(["blockBreak"]);
  });

  it("refits the steel when the card has changed size since Block was gained", async () => {
    stages.create.mockReturnValue({ draw: vi.fn(), dispose: stages.dispose });
    let height = 200;
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(() => 150);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(() => height);
    const card = (block: number, cue: CombatImpactCue | null) => (
      <div>
        <div className="combatant-art" />
        {shield(block, cue)}
      </div>
    );
    const { rerender } = render(card(9, null));
    await Promise.resolve();
    expect(stages.create).toHaveBeenCalledTimes(1);
    rerender(card(8, hit(false)));
    expect(stages.create).toHaveBeenCalledTimes(1);
    height = 260;
    rerender(card(4, { ...hit(false), sequence: 2 }));
    expect(stages.dispose).toHaveBeenCalledTimes(1);
    expect(stages.create).toHaveBeenCalledTimes(2);
  });
});
