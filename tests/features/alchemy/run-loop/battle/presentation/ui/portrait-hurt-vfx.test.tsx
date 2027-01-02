import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/alchemy/run-loop/battle/presentation/ui/hurt-spark-burst", () => ({
  HurtSparkBurst: ({ flashToken, colors }: { flashToken: number; colors: readonly string[] }) => (
    <div data-testid="portrait-impact-sparks" data-token={flashToken} data-colors={colors.join(",")} />
  ),
}));

vi.mock("@/features/alchemy/run-loop/battle/presentation/ui/impact-burst", () => ({
  ImpactBurst: ({ away, colors }: { away: number; colors: readonly string[] }) => (
    <div data-testid="impact-burst" data-away={away} data-colors={colors.join(",")} />
  ),
}));

import { PortraitImpactVfx } from "@/features/alchemy/run-loop/battle/presentation/ui/portrait-hurt-vfx";
import type { CombatImpactCue } from "@/features/alchemy/shared/types";

const makeCue = (overrides: Partial<CombatImpactCue> = {}): CombatImpactCue => ({
  sequence: 1,
  colors: ["#ef4444", "#f87171"],
  healthLost: true,
  amount: 10,
  periodic: false,
  recoil: true,
  ...overrides,
});

describe("PortraitImpactVfx", () => {
  afterEach(cleanup);

  it("renders nothing when pulse is null", () => {
    const { container } = render(<PortraitImpactVfx side="enemy" pulse={null} />);
    expect(container.firstChild).toBeNull();
  });

  it("renders both health-loss flash and spark burst for live damage", () => {
    render(<PortraitImpactVfx side="enemy" pulse={makeCue()} />);

    expect(screen.getByTestId("portrait-health-loss-flash")).toBeTruthy();
    const sparks = screen.getByTestId("portrait-impact-sparks");
    expect(sparks.getAttribute("data-token")).toBe("1");
    expect(sparks.getAttribute("data-colors")).toBe("#ef4444,#f87171");
  });

  it("suppresses the health-loss flash when isDead is true", () => {
    render(<PortraitImpactVfx side="enemy" pulse={makeCue()} isDead />);

    expect(screen.queryByTestId("portrait-health-loss-flash")).toBeNull();
    expect(screen.getByTestId("portrait-impact-sparks")).toBeTruthy();
  });

  it("suppresses the health-loss flash when healthLost is false", () => {
    render(<PortraitImpactVfx side="enemy" pulse={makeCue({ healthLost: false })} />);

    expect(screen.queryByTestId("portrait-health-loss-flash")).toBeNull();
    expect(screen.getByTestId("portrait-impact-sparks")).toBeTruthy();
  });

  it("respects explicit showHealthFlash override when provided", () => {
    const { rerender } = render(<PortraitImpactVfx side="enemy" pulse={makeCue()} isDead showHealthFlash={true} />);
    expect(screen.getByTestId("portrait-health-loss-flash")).toBeTruthy();

    rerender(<PortraitImpactVfx side="enemy" pulse={makeCue()} isDead={false} showHealthFlash={false} />);
    expect(screen.queryByTestId("portrait-health-loss-flash")).toBeNull();
  });

  it("updates spark token when pulse sequence advances", () => {
    const { rerender } = render(<PortraitImpactVfx side="enemy" pulse={makeCue({ sequence: 1 })} />);
    expect(screen.getByTestId("portrait-impact-sparks").getAttribute("data-token")).toBe("1");

    rerender(<PortraitImpactVfx side="enemy" pulse={makeCue({ sequence: 2 })} />);
    expect(screen.getByTestId("portrait-impact-sparks").getAttribute("data-token")).toBe("2");
  });

  it("throws the heaviest hits out the side away from the attacker", () => {
    const { rerender } = render(<PortraitImpactVfx side="enemy" pulse={makeCue({ emphasis: "crushing" })} />);
    const burst = () => screen.getByTestId("impact-burst");
    expect(burst().dataset.away).toBe("1");
    expect(burst().dataset.colors).toBe("#ef4444,#f87171");
    expect(screen.queryByTestId("portrait-impact-sparks")).toBeNull();

    rerender(<PortraitImpactVfx side="player" pulse={makeCue({ emphasis: "record" })} />);
    expect(burst().dataset.away).toBe("-1");
    expect(burst().dataset.colors).toBe("#ffe7ae,#ffb52e");

    // A reaction draws its own effect, and ordinary hits keep their sparks.
    rerender(<PortraitImpactVfx side="enemy" pulse={makeCue({ emphasis: "crushing", reactionColors: ["#67e8f9"] })} />);
    expect(screen.queryByTestId("impact-burst")).toBeNull();
    rerender(<PortraitImpactVfx side="enemy" pulse={makeCue({ emphasis: "big" })} />);
    expect(screen.queryByTestId("impact-burst")).toBeNull();
  });
});
