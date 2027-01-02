import { battlePresentation } from "@/app/battle-presentation";
import { render } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { defaultBattleState, type BattleState } from "@/lib/battle";
import { companionLibrary } from "@/lib/game-data";
import { BattleActors } from "@/features/alchemy/run-loop/screens/battle-screen/actors";
import { ShakingArtPanel, ShakingCompanionPanel } from "@/features/alchemy/run-loop/battle/presentation/actor-vfx";

vi.mock("@/features/alchemy/run-loop/battle/presentation/actor-vfx", () => ({
  ShakingArtPanel: vi.fn(({ artCorner }: { artCorner?: ReactNode }) => artCorner ?? null),
  ShakingCompanionPanel: vi.fn(() => null),
}));

beforeEach(() => vi.clearAllMocks());

const actors = (battleState: BattleState) => (
  <BattleActors
    presentation={battlePresentation}
    view={{
      battleState,
      characterId: "knight",
      heroArt: "/hero.webp",
      playerName: "Knight",
      aspectMode: "standard",
      stagePixelRatio: 1,
    }}
    feedback={{ playerStatusChips: [], enemyStatusChips: [], activeLabyrinthModifiers: [] }}
    refs={{
      endTurnButtonRef: { current: null },
      handCardRefs: { current: {} },
      drawPileRef: { current: null },
      discardPileRef: { current: null },
      battleSceneRef: { current: null },
      playerPanelRef: { current: null },
      enemyPanelRef: { current: null },
    }}
  />
);

it("lands the opening Companion when it is summoned again after being replaced", () => {
  const [first, second] = Object.values(companionLibrary);
  const summoned = (activeCompanion: BattleState["activeCompanion"]) => {
    rerender(actors({ ...defaultBattleState(), activeCompanion }));
    return vi.mocked(ShakingCompanionPanel).mock.lastCall?.[0].summoned;
  };
  const { rerender } = render(actors({ ...defaultBattleState(), activeCompanion: first! }));
  expect(summoned(first!)).toBe(false);
  expect(summoned(second!)).toBe(true);
  expect(summoned(first!)).toBe(true);
});

it.each([
  { playerHealth: 0, deathsDoorActive: false, dead: true },
  { playerHealth: 0, deathsDoorActive: true, dead: false },
  { playerHealth: 1, deathsDoorActive: false, dead: false },
])("player death presentation follows defeat: %j", ({ playerHealth, deathsDoorActive, dead }) => {
  render(actors({ ...defaultBattleState(), playerHealth, deathsDoorActive }));
  expect(vi.mocked(ShakingArtPanel).mock.calls.find(([props]) => props.side === "player")?.[0]).toEqual(
    expect.objectContaining({ isDead: dead, turnUrgentHide: dead }),
  );
});
