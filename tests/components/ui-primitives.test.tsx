import { createCleanup } from "@/lib/cleanup";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Progress } from "@/components/ui/progress";
import { Switch } from "@/components/ui/switch";
import { TextAnimate } from "@/components/ui/text-animate";

afterEach(cleanup);

describe("Switch", () => {
  it("reports controlled state changes in both directions", async () => {
    const onCheckedChange = vi.fn();
    const { rerender } = render(<Switch checked={false} onCheckedChange={onCheckedChange} />);
    const switchEl = screen.getByRole("switch");
    await userEvent.click(switchEl);
    expect(onCheckedChange).toHaveBeenLastCalledWith(true);
    rerender(<Switch checked onCheckedChange={onCheckedChange} />);
    expect(switchEl.getAttribute("aria-checked")).toBe("true");
    await userEvent.click(switchEl);
    expect(onCheckedChange).toHaveBeenLastCalledWith(false);
  });

  it("does not fire when disabled", async () => {
    const onCheckedChange = vi.fn();
    render(<Switch checked={false} disabled onCheckedChange={onCheckedChange} />);
    const switchEl = screen.getByRole("switch");
    expect(switchEl.hasAttribute("disabled")).toBe(true);
    await userEvent.click(switchEl);
    expect(onCheckedChange).not.toHaveBeenCalled();
  });
});

describe("Progress", () => {
  function getFill(container: HTMLElement): HTMLElement {
    return container.firstChild!.firstChild as HTMLElement;
  }

  it("keeps the visible fill and accessible value in sync as progress changes", () => {
    const { container, rerender } = render(<Progress value={50} aria-label="Health" />);
    const progressbar = screen.getByRole("progressbar", { name: "Health" });
    expect(progressbar.getAttribute("aria-valuemin")).toBe("0");
    expect(progressbar.getAttribute("aria-valuemax")).toBe("100");
    expect(progressbar.getAttribute("aria-valuenow")).toBe("50");
    expect(getFill(container).style.width).toBe("50%");

    for (const [value, expected] of [
      [150, 100],
      [-10, 0],
      [undefined, 0],
      [Number.NaN, 0],
      [75, 75],
    ] as const) {
      rerender(<Progress value={value} aria-label="Health" />);
      expect(getFill(container).style.width, `fill for ${value}`).toBe(`${expected}%`);
      expect(progressbar.getAttribute("aria-valuenow"), `accessible value for ${value}`).toBe(String(expected));
    }
  });

  it("never lets fillStyle override the value-driven width", () => {
    // A JS caller bypassing types could still pass width; value must win.
    const sneakyFill = { backgroundColor: "red", width: "99%" };
    const { container } = render(<Progress value={30} aria-label="Health" fillStyle={sneakyFill as never} />);
    expect(getFill(container).style.width).toBe("30%");
    expect(getFill(container).style.backgroundColor).toBe("red");
  });
});

class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

describe("TextAnimate", () => {
  beforeEach(() => {
    vi.stubGlobal("IntersectionObserver", IntersectionObserverStub);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("announces text once with word spans hidden from assistive tech", () => {
    const { container } = render(<TextAnimate>Enter the labyrinth</TextAnimate>);
    const paragraph = screen.getByLabelText("Enter the labyrinth");
    expect(paragraph.textContent).toBe("Enter the labyrinth");
    const labelled = container.querySelectorAll("[aria-label]");
    expect(labelled.length).toBe(1);
    expect(labelled[0]).toBe(paragraph);
    for (const word of paragraph.querySelectorAll(":scope > span")) {
      expect(word.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("preserves intentional spacing and line breaks instead of collapsing them", () => {
    render(<TextAnimate>{"First  second\nthird"}</TextAnimate>);
    // Testing Library collapses whitespace by default; match the raw string.
    const paragraph = screen.getByLabelText("First  second\nthird", { normalizer: (text) => text });
    expect(paragraph.textContent).toBe("First  second\nthird");
  });

  it("renders static text immediately when reduced motion is preferred", () => {
    const original = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
    });
    using _scopeCleanup = createCleanup(() =>
      Object.defineProperty(window, "matchMedia", { configurable: true, value: original }),
    );

    render(<TextAnimate>Quiet words</TextAnimate>);
    const paragraph = screen.getByLabelText("Quiet words");
    // Static path: a single text node, no animated word spans.
    expect(paragraph.childElementCount).toBe(0);
    expect(paragraph.textContent).toBe("Quiet words");
  });
});
