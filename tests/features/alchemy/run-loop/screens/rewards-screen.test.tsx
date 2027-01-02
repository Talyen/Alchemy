import { makeDamageCard } from "../../../../fixtures/cards";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RewardsScreen } from "@/features/alchemy/run-loop/screens/rewards-screen";
import { flyCardToDeck } from "@/features/alchemy/shared/ui/fly-card-to-deck";
import { createEmptyRewardState } from "@/lib/active-run-session";
import { type BattleCard } from "@/lib/game-data";
import { useUiStore } from "@/features/alchemy/shared/stores/react/ui-store";
import { installReadyArtworkForTests, waitForArtwork } from "../../../../helpers/artwork-test";

import { installFocusInputForTests } from "../../../../helpers/focus-input-test";

vi.mock("@/features/alchemy/shared/ui/fly-card-to-deck", () => ({ flyCardToDeck: vi.fn(() => false) }));

installFocusInputForTests(true);

const testCard: BattleCard = makeDamageCard("physical", 6, {
  id: "slash",
  title: "Slash",
  descriptionLines: ["Deal 6 damage."],
});

const rewardState = Object.freeze({ ...createEmptyRewardState(), choices: [testCard] });

installReadyArtworkForTests();

beforeEach(() => {
  useUiStore.setState({ hoveredCardId: null, shimmerState: null, plasmaInteraction: null });
});

afterEach(() => {
  cleanup();
});

describe("RewardsScreen", () => {
  it.each([
    ["fades the claimed card once its copy flies", true],
    ["keeps the claimed card lit when nothing flies", false],
  ])("%s", async (_, flies) => {
    vi.mocked(flyCardToDeck).mockReturnValue(flies);
    const { container } = render(<RewardsScreen rewardState={rewardState} onSkip={vi.fn()} onClaimReward={vi.fn()} />);
    await userEvent.setup().click(screen.getByRole("button", { name: /Slash/ }));
    expect(container.querySelector("[data-reward-selected]")).not.toBeNull();
    expect(container.querySelector("[data-joins-deck]") !== null).toBe(flies);
  });

  it("selects the displayed reward without changing the committed selection", async () => {
    const user = userEvent.setup();
    const onClaimReward = vi.fn();

    render(<RewardsScreen rewardState={rewardState} onSkip={vi.fn()} onClaimReward={onClaimReward} />);

    await user.click(screen.getByRole("button", { name: /select slash/i }));

    expect(onClaimReward).toHaveBeenCalledExactlyOnceWith("slash");
    expect(screen.getByRole("heading", { name: "Victory" })).toBeTruthy();
    expect(rewardState.selectedId).toBeNull();
  });

  it("keeps locked rewards inspectable while blocking pointer and keyboard claims and Skip", async () => {
    const onClaimReward = vi.fn();
    const onSkip = vi.fn();
    const user = userEvent.setup();
    render(<RewardsScreen rewardState={rewardState} claimInFlight onSkip={onSkip} onClaimReward={onClaimReward} />);

    const reward = screen.getByRole("button", { name: /select slash/i });
    expect(reward.getAttribute("aria-disabled")).toBe("true");
    await user.tab();
    expect(document.activeElement).toBe(reward);
    await user.keyboard("{Enter} ");
    await user.click(reward);
    expect(onClaimReward).not.toHaveBeenCalled();
    const skip = screen.getByRole("button", { name: /skip/i });
    expect(skip).toHaveProperty("disabled", true);
    await user.click(skip);
    expect(onSkip).not.toHaveBeenCalled();
  });

  it("swaps reward choices with their content after the outgoing fade", async () => {
    const { rerender } = render(<RewardsScreen rewardState={rewardState} onSkip={vi.fn()} onClaimReward={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Choose a Reward" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /select slash/i })).toBeTruthy();

    rerender(
      <RewardsScreen
        rewardState={{
          ...createEmptyRewardState(),
          rewardType: "trinket",
          choices: [
            {
              id: "lucky-coin",
              title: "Lucky Coin",
              descriptionLines: ["Gain 5 gold."],
              art: "",
              effects: {},
            },
          ],
        }}
        onSkip={vi.fn()}
        onClaimReward={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: /select slash/i })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /select lucky coin/i })).toBeNull();
    expect(await screen.findByRole("button", { name: /select lucky coin/i })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Choose a Reward" })).toBeTruthy();

    rerender(
      <RewardsScreen
        rewardState={{
          ...createEmptyRewardState(),
          rewardType: "gear",
          choices: [{ instanceId: "basic-sword", definitionId: "longsword-basic", affixes: [] }],
        }}
        onSkip={vi.fn()}
        onClaimReward={vi.fn()}
      />,
    );
    expect(await screen.findByRole("button", { name: /select longsword/i })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Choose a Reward" })).toBeTruthy();
  });

  it("shows card effect description on hover and keyboard focus of a reward choice", async () => {
    render(<RewardsScreen rewardState={rewardState} onSkip={vi.fn()} onClaimReward={vi.fn()} />);

    await waitForArtwork();
    const button = screen.getByRole("button", { name: /select slash/i });
    const wrapper = button.parentElement as HTMLElement;
    fireEvent.mouseEnter(wrapper);

    await waitFor(() => {
      const panel = document.querySelector(".hover-popup-panel[data-visible]");
      expect(panel?.textContent).toContain("Deal");
      expect(panel?.textContent).toContain("6");
    });

    fireEvent.mouseLeave(wrapper);
    await waitFor(() => {
      expect(document.querySelector(".hover-popup-panel[data-visible]")).toBeNull();
    });

    button.focus();
    fireEvent.focus(button);
    await waitFor(() => {
      expect(document.querySelector(".hover-popup-panel[data-visible]")?.textContent).toContain("Deal");
    });
  });

  it("does not select or dim choices when onClaimReward rejects the click", async () => {
    const user = userEvent.setup();
    const onClaimReward = vi.fn(() => false);
    render(<RewardsScreen rewardState={rewardState} onSkip={vi.fn()} onClaimReward={onClaimReward} />);

    await user.click(screen.getByRole("button", { name: /select slash/i }));
    expect(onClaimReward).toHaveBeenCalledWith("slash");
    expect(document.querySelector("[data-reward-selected]")).toBeNull();
    expect(document.querySelector(".reward-choice-dim")).toBeNull();
  });
});
