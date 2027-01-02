import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const play = vi.fn();
const dispose = vi.fn();
vi.mock("@/lib/animation/reaction-effect-renderer", () => ({
  createReactionEffectRenderer: () => ({ play, dispose }),
}));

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

describe("ReactionEffect", () => {
  beforeEach(() => {
    play.mockClear();
    dispose.mockClear();
  });
  afterEach(cleanup);

  it("plays once per reacting impact and releases its renderer", () => {
    const shatter = cue({ reactionIds: ["shatter"] });
    const { rerender, unmount } = render(<ReactionEffect pulse={null} />);
    rerender(<ReactionEffect pulse={shatter} />);
    rerender(<ReactionEffect pulse={{ ...shatter }} />);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.calls[0]![0]).toEqual(["shatter"]);

    rerender(<ReactionEffect pulse={cue({ sequence: 2 })} />);
    expect(play).toHaveBeenCalledTimes(1);
    rerender(<ReactionEffect pulse={cue({ sequence: 3, reactionIds: ["frostfire", "rupture"] })} />);
    expect(play).toHaveBeenCalledTimes(2);

    unmount();
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
