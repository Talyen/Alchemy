import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const play = vi.fn();
const dispose = vi.fn();
const onSupport = vi.fn();
vi.mock("@/lib/animation/reaction-effect-renderer", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  createReactionEffectRenderer: () => ({ play, dispose }),
}));

import { PortraitImpactWave } from "@/features/alchemy/run-loop/battle/presentation/ui/portrait-hurt-vfx";
import { ReactionEffect } from "@/features/alchemy/run-loop/battle/presentation/ui/reaction-effect";
import type { CombatImpactCue } from "@/features/alchemy/shared/types";

const cue = (overrides: Partial<CombatImpactCue> = {}): CombatImpactCue => ({
  sequence: 1,
  colors: ["#ffffff"],
  healthLost: true,
  amount: 10,
  periodic: false,
  recoil: true,
  ...overrides,
});
const rings = () => screen.getByTestId("portrait-impact-wave").querySelectorAll(".portrait-impact-ring").length;

describe("ReactionEffect", () => {
  beforeEach(() => {
    play.mockClear();
    dispose.mockClear();
  });
  afterEach(cleanup);

  it("plays once per reacting impact and releases its renderer", () => {
    const shatter = cue({ reactionIds: ["shatter"] });
    const { rerender, unmount } = render(<ReactionEffect onSupport={onSupport} pulse={null} />);
    rerender(<ReactionEffect onSupport={onSupport} pulse={shatter} />);
    rerender(<ReactionEffect onSupport={onSupport} pulse={{ ...shatter }} />);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.calls[0]![0]).toEqual(["shatter"]);

    rerender(<ReactionEffect onSupport={onSupport} pulse={cue({ sequence: 2 })} />);
    expect(play).toHaveBeenCalledTimes(1);
    rerender(
      <ReactionEffect onSupport={onSupport} pulse={cue({ sequence: 3, reactionIds: ["frostfire", "rupture"] })} />,
    );
    expect(play).toHaveBeenCalledTimes(2);

    expect(onSupport).toHaveBeenLastCalledWith(true);
    unmount();
    expect(onSupport).toHaveBeenLastCalledWith(false);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it("keeps keyword rings only for reactions without an effect of their own", () => {
    const colors = ["#111111", "#222222"];
    const { rerender } = render(
      <PortraitImpactWave drawsReactions pulse={cue({ reactionColors: colors, reactionIds: ["consecration"] })} />,
    );
    expect(rings()).toBe(2);
    rerender(
      <PortraitImpactWave drawsReactions pulse={cue({ reactionColors: colors, reactionIds: ["toxicShock"] })} />,
    );
    expect(rings()).toBe(0);
    rerender(<PortraitImpactWave pulse={cue({ reactionColors: colors, reactionIds: ["toxicShock"] })} />);
    expect(rings()).toBe(2);
  });
});
