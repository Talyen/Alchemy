import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ESCAPE_PRIORITY, pushEscapeHandler, resetEscapeStackForTests } from "@/app/escape-stack";
import { CampfireScreen } from "@/features/alchemy/run-loop/screens/campfire-screen";
import { emptyAlchemyVisit } from "@/lib/active-run-session/alchemy-visits";
import { cardById } from "@/lib/game-data";
import { installDisabledAnimationsForTests } from "../../../../helpers/animation-test";
vi.mock("@/features/alchemy/shared/ui/cards/selectable-card", () => ({
  SelectableCard: ({ card, onSelect }: { card: { title: string }; onSelect: () => void }) => (
    <button onClick={onSelect}>{card.title}</button>
  ),
}));
vi.mock(
  "@/features/alchemy/shared/ui/cards/card-selection-grid",
  () => import("../../../../helpers/shop-screen-ui-mocks"),
);
const playBrew = vi.hoisted(() => vi.fn((_options: { onDone: () => void }) => () => {}));
vi.mock("@/lib/animation/card-ceremony", () => ({
  captureCardPicture: () => ({ image: {} }),
  captureCardPictures: () => [{ image: {} }],
  pictureColor: () => "#ffffff",
  playBrew,
  warmCeremony: vi.fn(),
}));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  resetEscapeStackForTests();
});
const offers = [cardById["health-potion"]!, cardById["mana-potion"]!, cardById["stoneskin-potion"]!];
function props() {
  return {
    playerHealth: 20,
    maxHealth: 100,
    healFraction: 0.3,
    runDeck: [],
    visit: { ...emptyAlchemyVisit(), offers },

    onRest: vi.fn(() => true),
    onBrew: vi.fn(() => null),
    onContinue: vi.fn(),
  };
}
describe("Campfire Rest or Brew", () => {
  installDisabledAnimationsForTests();
  it("offers three cards without a preview and grants on selection, with concise failure feedback", () => {
    const p = props();
    render(<CampfireScreen {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Brew Potion" }));
    expect(screen.getByRole("heading", { name: "Choose a Potion" })).toBeTruthy();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByLabelText("Brew preview")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Health Potion" }));
    expect(p.onBrew).toHaveBeenCalledExactlyOnceWith({ kind: "new", offerIndex: 0 });
    expect(screen.getByRole("alert").textContent).toBe("This Potion is no longer available.");
    expect(p.onRest).not.toHaveBeenCalled();
  });
  it.each(["Back", "Escape"])("%s returns from Potion choice to Rest without spending the visit", (action) => {
    const p = props();
    render(<CampfireScreen {...p} />);
    fireEvent.click(screen.getByRole("button", { name: "Brew Potion" }));
    if (action === "Back") fireEvent.click(screen.getByRole("button", { name: "Back" }));
    else fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("button", { name: /^Rest$/ })).toBeTruthy();
    expect(p.onBrew).not.toHaveBeenCalled();
    expect(p.onRest).not.toHaveBeenCalled();
  });
  it("opens mixing automatically and confirms two ingredients without a price", () => {
    const p = props();
    render(<CampfireScreen {...p} runDeck={offers.slice(0, 2)} />);
    fireEvent.click(screen.getByRole("button", { name: "Brew Potion" }));
    expect(screen.getByRole("heading", { name: "Mix Potion" })).toBeTruthy();
    expect(screen.queryByText("Choose a Potion")).toBeNull();
    expect(screen.queryByRole("button", { name: "Strengthen" })).toBeNull();
    const mix = screen.getByRole("button", { name: "Mix" }) as HTMLButtonElement;
    expect(mix.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Choose Potion for slot 1" }));
    fireEvent.click(screen.getByRole("button", { name: "Health Potion" }));
    fireEvent.click(screen.getByRole("button", { name: "Choose Potion for slot 2" }));
    fireEvent.click(screen.getByRole("button", { name: "Mana Potion" }));
    expect(screen.getByLabelText("Brew preview")).toBeTruthy();
    fireEvent.click(mix);
    expect(p.onBrew).toHaveBeenCalledExactlyOnceWith({ kind: "combine", indices: [0, 1] });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByRole("button", { name: /^Rest$/ })).toBeTruthy();
  });
  it("shows the restored result and Loot without allowing another action", () => {
    const p = props();
    render(<CampfireScreen {...p} visit={{ ...p.visit, completed: true, result: offers[0]! }} />);
    expect(screen.getByRole("button", { name: "Health Potion" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Brew Potion" })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Rest$/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Loot" }));
    expect(p.onContinue).toHaveBeenCalledOnce();
  });
  it("holds the pre-Rest Health until saving finishes, then animates forward", async () => {
    const p = props();
    let saved: (() => void) | undefined;
    const afterProgressSaved = (feedback: () => void) => {
      saved = feedback;
    };
    const { rerender } = render(<CampfireScreen {...p} afterProgressSaved={afterProgressSaved} />);
    fireEvent.click(screen.getByRole("button", { name: /^Rest$/ }));
    expect(p.onRest).toHaveBeenCalledOnce();
    rerender(
      <CampfireScreen
        {...p}
        playerHealth={50}
        visit={{ ...p.visit, completed: true }}
        afterProgressSaved={afterProgressSaved}
      />,
    );
    expect(screen.getByText("20 / 100")).toBeTruthy();
    act(() => saved!());
    await waitFor(() => expect(screen.getByText("50 / 100")).toBeTruthy());
  });

  it("clears a previous Rest failure after a later Rest succeeds", () => {
    const p = { ...props(), onRest: vi.fn(() => false) };
    render(<CampfireScreen {...p} />);
    fireEvent.click(screen.getByRole("button", { name: /^Rest$/ }));
    expect(screen.getByRole("alert")).toBeTruthy();
    p.onRest.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: /^Rest$/ }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

it("heals after the brewed Potion is revealed", async () => {
  // jsdom times frames from its own start, which can trail performance.now() on a long-lived worker.
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
    window.setTimeout(() => frame(performance.now()), 16),
  );
  vi.stubGlobal("cancelAnimationFrame", (id: number) => window.clearTimeout(id));
  const p = { ...props(), brewHealing: 15, onBrew: vi.fn(() => offers[0]!) };
  const { rerender } = render(<CampfireScreen {...p} />);
  fireEvent.click(screen.getByRole("button", { name: "Brew Potion" }));
  fireEvent.click(screen.getByRole("button", { name: "Health Potion" }));
  rerender(<CampfireScreen {...p} playerHealth={35} visit={{ ...p.visit, completed: true, result: offers[0]! }} />);
  const meter = () =>
    screen
      .getByText(/ \/ 100/)
      .closest("[data-ceremony]")
      ?.getAttribute("data-ceremony");
  expect(playBrew).toHaveBeenCalledOnce();
  expect(meter()).toBe("running");
  await act(
    () =>
      new Promise<void>((resolve) => {
        setTimeout(resolve, 60);
      }),
  );
  expect(screen.getByText("20 / 100")).toBeTruthy();

  // The reveal itself answers Escape by skipping, so the menu beneath must not open too.
  const openMenu = vi.fn();
  pushEscapeHandler({ id: "menu", priority: ESCAPE_PRIORITY.APP_MENU, onEscape: openMenu });
  fireEvent.keyDown(window, { key: "Escape" });
  expect(openMenu).not.toHaveBeenCalled();

  act(() => playBrew.mock.calls[0]![0].onDone());
  expect(meter()).toBe("done");
  fireEvent.keyDown(window, { key: "Escape" });
  expect(openMenu).toHaveBeenCalledOnce();
  await waitFor(() => expect(screen.getByText("35 / 100")).toBeTruthy(), { timeout: 3000 });
});
