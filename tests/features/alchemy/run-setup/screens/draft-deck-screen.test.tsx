import "../../../../helpers/mock-audio";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DraftDeckScreen } from "@/features/alchemy/run-setup/screens/draft-deck-screen";
import type { BattleCard } from "@/lib/game-data";
import { DRAFT_ROUNDS, MOTION_FADE_MS } from "@/lib/game-constants";
import { resolveGameDelay } from "@/lib/animation/game-timer";
import { makeTestCard } from "../../../../fixtures/battle";
import { useUiStore } from "@/features/alchemy/shared/stores/react/ui-store";

describe("DraftDeckScreen", () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    useUiStore.setState({ hoveredCardId: null, shimmerState: null, plasmaInteraction: null });
  });

  it("finishes the final pick before enabling Continue and dispatches completion", async () => {
    vi.useFakeTimers();
    const onComplete = vi.fn();
    const onPick = vi.fn(() => true);
    const drafting = Array.from({ length: DRAFT_ROUNDS - 1 }, (_, index) =>
      makeTestCard({ id: `drafted-${index}`, title: `Drafted ${index}` }),
    );
    const choices = [
      makeTestCard({ id: "final-a", title: "Final A" }),
      makeTestCard({ id: "final-b", title: "Final B" }),
      makeTestCard({ id: "final-c", title: "Final C" }),
    ];
    const completed = [...drafting, makeTestCard({ id: "final-a", title: "Final A" })];

    const { rerender } = render(
      <DraftDeckScreen onComplete={onComplete} draftedCards={drafting} draftChoices={choices} onPick={onPick} />,
    );
    expect(screen.getByText("Draft a Deck")).toBeDefined();
    expect(screen.queryByText("Draft Complete")).toBeNull();
    expect(screen.queryByRole("button", { name: /Continue/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Select Final A" }));
    expect(onPick).toHaveBeenCalledExactlyOnceWith("final-a");
    expect(onComplete).not.toHaveBeenCalled();

    rerender(<DraftDeckScreen onComplete={onComplete} draftedCards={completed} draftChoices={[]} onPick={onPick} />);

    expect(screen.getByText("Draft a Deck")).toBeDefined();
    expect(screen.queryByText("Draft Complete")).toBeNull();
    expect(screen.queryByRole("button", { name: /Continue/i })).toBeNull();

    await act(async () => {
      vi.advanceTimersByTime(resolveGameDelay(MOTION_FADE_MS));
      await Promise.resolve();
    });
    await act(async () => {
      vi.advanceTimersByTime(20);
    });

    expect(screen.getByText("Draft Complete")).toBeDefined();
    expect(screen.queryByText("Draft a Deck")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(onComplete).toHaveBeenCalledExactlyOnceWith();
  });

  it("offers Continue when motion is reduced partway through the draft", async () => {
    vi.useFakeTimers();
    const originalAnimate = Element.prototype.animate;
    const animation = { cancel: vi.fn(), finished: new Promise(() => {}), addEventListener: vi.fn() };
    Element.prototype.animate = vi.fn(() => animation as unknown as Animation);
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 140));
    try {
      const props = { onComplete: vi.fn(), onPick: vi.fn(() => true) };
      const drafted = Array.from({ length: DRAFT_ROUNDS }, (_, index) =>
        makeTestCard({ id: `drafted-${index}`, title: `Drafted ${index}`, art: "card.webp" }),
      );
      const last = drafted[DRAFT_ROUNDS - 1]!;
      const { rerender } = render(
        <DraftDeckScreen {...props} draftedCards={drafted.slice(0, -1)} draftChoices={[last]} />,
      );
      fireEvent.click(screen.getByRole("button", { name: `Select ${last.title}` }));
      expect(document.querySelector(".card-to-deck-flight")).not.toBeNull();

      localStorage.setItem("alchemy-disable-animations", "true");
      rerender(<DraftDeckScreen {...props} draftedCards={drafted} draftChoices={[]} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(MOTION_FADE_MS * 4);
      });

      // Artwork never decodes here, so the screen around it stays inert; the button's own row must not.
      expect(screen.getByText("Continue").parentElement?.hasAttribute("inert")).toBe(false);
    } finally {
      localStorage.removeItem("alchemy-disable-animations");
      Element.prototype.animate = originalAnimate;
      rect.mockRestore();
      document.querySelectorAll(".card-to-deck-flight").forEach((copy) => copy.remove());
    }
  });

  it("keeps a quick second pick out of the stack until its own landing", async () => {
    vi.useFakeTimers();
    const originalAnimate = Element.prototype.animate;
    const flights: Animation[] = [];
    Element.prototype.animate = vi.fn(function (this: Element) {
      const animation = { cancel: vi.fn() } as unknown as Animation;
      if (this.classList.contains("card-to-deck-flight")) flights.push(animation);
      return animation;
    });
    const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 100, 140));
    const stacked = () => screen.getByTestId("draft-stack").querySelectorAll("img").length;
    const land = (flight: Animation | undefined) =>
      act(() => flight?.onfinish?.call(flight, new Event("finish") as AnimationPlaybackEvent));
    try {
      const [first, second, third] = ["first", "second", "third"].map((id) =>
        makeTestCard({ id, title: id, art: "card.webp" }),
      ) as [BattleCard, BattleCard, BattleCard];
      const props = { onComplete: vi.fn(), onPick: vi.fn(() => true) };
      const { rerender } = render(<DraftDeckScreen {...props} draftedCards={[]} draftChoices={[first]} />);
      props.onPick.mockReturnValueOnce(false);
      fireEvent.click(screen.getByRole("button", { name: "Select first" }));
      expect(flights).toHaveLength(0);

      fireEvent.click(screen.getByRole("button", { name: "Select first" }));
      rerender(<DraftDeckScreen {...props} draftedCards={[first]} draftChoices={[second]} />);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(resolveGameDelay(MOTION_FADE_MS) + 20);
      });
      fireEvent.click(screen.getByLabelText("Select second"));
      // The first card stays out even before the second pick has saved.
      expect(stacked()).toBe(0);
      rerender(<DraftDeckScreen {...props} draftedCards={[first, second]} draftChoices={[third]} />);
      expect(flights).toHaveLength(2);
      expect(stacked()).toBe(0);

      land(flights[0]);
      expect(stacked()).toBe(1);
      land(flights[1]);
      expect(stacked()).toBe(2);
    } finally {
      Element.prototype.animate = originalAnimate;
      rect.mockRestore();
      document.querySelectorAll(".card-to-deck-flight").forEach((copy) => copy.remove());
    }
  });
});
