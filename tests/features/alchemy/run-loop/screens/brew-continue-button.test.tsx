import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { BrewContinueButton } from "@/features/alchemy/run-loop/screens/brewing/brew-preparation-frame";
import { focusControl } from "@/features/alchemy/shared/ui/dialogs/focus-eligibility";

vi.mock("@/features/alchemy/shared/ui/dialogs/focus-eligibility", async (original) => ({
  ...(await original<object>()),
  focusControl: vi.fn(),
}));

it("takes focus once the reveal hands over Continue", () => {
  const { rerender } = render(<BrewContinueButton ready />);
  expect(focusControl).not.toHaveBeenCalled();
  rerender(<BrewContinueButton ready onContinue={vi.fn()} />);
  expect(focusControl).toHaveBeenCalledExactlyOnceWith(screen.getByRole("button", { name: "Continue" }));
});
