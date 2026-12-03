import { makeTestCard } from "../../../../fixtures/cards";
import { describe, expect, it, vi } from "vitest";
import {
  createNextRewardState,
  getRandomPotionCard,
  finalizeRewardState,
} from "@/features/alchemy/run-loop/navigation/reward-flow";
import { getVictoryBonusCardChoices } from "@/features/alchemy/run-loop/navigation/reward-offers";
import { createEmptyRewardState, type BoonRewardState } from "@/lib/active-run-session";
import * as cardPools from "@/lib/game-data/cards/card-pools";
import { getOfferableCardPool, getStandardPotionPool } from "@/lib/game-data/cards/card-pools";
import { emptyInventory } from "@/lib/homestead/inventory";
import { type BattleCard, type TrinketEntry } from "@/lib/game-data";

describe("reward flow orchestration", () => {
  it("createNextRewardState clears choices, gold, and selection but keeps destinations and selectedBossId", () => {
    const previous = {
      ...createEmptyRewardState(["Normal Combat", "Campfire"]),
      choices: [{ id: "card-a", title: "A", descriptionLines: [""], art: "", cost: 1, effects: {} }],
      gold: 12,
      selectedId: "card-a",
      rewardType: "trinket" as const,
      selectedBossId: "boss-1",
    };

    const next = createNextRewardState(previous);

    expect(next.choices).toEqual([]);
    expect(next.gold).toBe(0);
    expect(next.selectedId).toBeNull();
    expect(next.rewardType).toBe("card");
    expect(next.destinations).toEqual(["Normal Combat", "Campfire"]);
    expect(next.selectedBossId).toBe("boss-1");
    expect(next.materials).toEqual(emptyInventory());
  });

  describe("Companion bonus card offers", () => {
    it("returns three unique companion cards", () => {
      const choices = getVictoryBonusCardChoices(() => 0, ["companion"])!;

      expect(choices).toHaveLength(3);
      expect(new Set(choices.map((card) => card.id)).size).toBe(3);
      expect(choices.every((card) => card.effects.some((effect) => effect.kind === "summon-companion"))).toBe(true);
    });

    it("draws companion cards from the offerable pool", () => {
      const offerableIds = new Set(getOfferableCardPool().map((card) => card.id));
      for (const choice of getVictoryBonusCardChoices(() => 0.3, ["companion"])!) {
        expect(offerableIds.has(choice.id)).toBe(true);
      }
    });

    it("uses Fisher-Yates ordering with injected rng", () => {
      const choices = getVictoryBonusCardChoices(() => 0, ["companion"])!.map((card) => card.id);

      expect(choices).toEqual(["lizard-scout-companion", "frost-whelp-companion", "bear-companion"]);
    });
  });

  describe("finalizeRewardState", () => {
    const cardChoice: BattleCard = makeTestCard({ id: "slash", title: "Slash", descriptionLines: ["Deal damage"] });
    const companionChoice: BattleCard = makeTestCard({
      id: "wolf-companion",
      title: "Wolf",
      descriptionLines: ["Summon wolf"],
    });
    const boonChoice: TrinketEntry = {
      id: "bone-charm",
      title: "Bone Charm",
      descriptionLines: ["Heal on kill"],
      art: "",
      effects: {},
    };

    function stampedRewardState(
      overrides: Partial<ReturnType<typeof createEmptyRewardState>> = {},
      victory: {
        enemyType: "normal" | "elite" | "boss";
        contentSystem: "campaign" | "labyrinth" | "wildwood";
      } = {
        enemyType: "normal",
        contentSystem: "campaign",
      },
    ) {
      return {
        ...createEmptyRewardState(),
        ...overrides,
        lastVictoryEnemyType: victory.enemyType,
        lastVictoryContentSystem: victory.contentSystem,
      };
    }

    it("returns the selected card reward and routes normal campaign fights to destination", () => {
      const result = finalizeRewardState({
        rewardState: stampedRewardState({
          choices: [cardChoice],
          gold: 10,
          materials: emptyInventory(),
          selectedId: "slash",
          destinations: ["Campfire"],
          rewardType: "card",
        }),
        companionRewardCards: null,
      });

      expect(result.selectedReward).toEqual({ rewardType: "card", choice: cardChoice });
      expect(result.route).toBe("destination");
      expect(result.nextRewardState).toEqual(expect.objectContaining({ choices: [], destinations: ["Campfire"] }));
    });

    it("preserves selected boss metadata for the destination preview", () => {
      const result = finalizeRewardState({
        rewardState: stampedRewardState({
          choices: [cardChoice],
          gold: 10,
          materials: emptyInventory(),
          selectedId: "slash",
          destinations: ["Boss Combat"],
          rewardType: "card",
          selectedBossId: "frostwarden",
        }),
        companionRewardCards: null,
      });

      expect(result.nextRewardState.selectedBossId).toBe("frostwarden");
    });

    it("returns the selected boon reward", () => {
      const rewardState = {
        ...stampedRewardState({}),
        rewardType: "boon",
        choices: [boonChoice],
        gold: 10,
        materials: emptyInventory(),
        selectedId: "bone-charm",
      } satisfies BoonRewardState;
      const result = finalizeRewardState({
        rewardState,
        companionRewardCards: null,
      });

      expect(result.selectedReward).toEqual({ rewardType: "boon", choice: boonChoice });
    });

    it("creates the companion reward step before routing onward", () => {
      const result = finalizeRewardState({
        rewardState: stampedRewardState(
          {
            choices: [cardChoice],
            gold: 10,
            materials: emptyInventory(),
            selectedId: "slash",
            destinations: ["Mystery"],
            rewardType: "card",
          },
          { enemyType: "normal", contentSystem: "labyrinth" },
        ),
        companionRewardCards: [companionChoice],
      });

      expect(result.route).toBe("companion-reward");
      expect(result.clearCompanionRewardCards).toBe(true);
      expect(result.nextRewardState).toEqual(
        expect.objectContaining({
          choices: [companionChoice],
          gold: 0,
          materials: emptyInventory(),
          selectedId: null,
          destinations: ["Mystery"],
          rewardType: "card",
          lastVictoryEnemyType: "normal",
          lastVictoryContentSystem: "labyrinth",
        }),
      );
    });

    it.each(["elite", "boss"] as const)("routes labyrinth %s rewards back to the labyrinth map", (enemyType) => {
      const result = finalizeRewardState({
        rewardState: stampedRewardState({}, { enemyType, contentSystem: "labyrinth" }),
        companionRewardCards: null,
      });

      expect(result.route).toBe("labyrinth-map");
    });

    it("routes campaign boss rewards to act completion", () => {
      const result = finalizeRewardState({
        rewardState: stampedRewardState({}, { enemyType: "boss", contentSystem: "campaign" }),
        companionRewardCards: null,
      });

      expect(result.route).toBe("act-complete");
    });

    it("routes wildwood rewards to wildwood victory", () => {
      const result = finalizeRewardState({
        rewardState: stampedRewardState({}, { enemyType: "normal", contentSystem: "wildwood" }),
        companionRewardCards: null,
      });

      expect(result.route).toBe("wildwood-victory");
    });
  });

  describe("getRandomPotionCard", () => {
    it("returns a standard potion from the shared pool", () => {
      const pool = getStandardPotionPool();
      const card = getRandomPotionCard(() => 0);
      expect(card?.id).toBe(pool[0]?.id);
      expect(card?.id).toMatch(/-potion$/);
      expect(card?.id).not.toBe("mixed-potion");
    });

    it("uses injectable rng for stable selection", () => {
      const pool = getStandardPotionPool();
      const card = getRandomPotionCard(() => 0.99);
      expect(card?.id).toBe(pool[pool.length - 1]?.id);
    });

    it("returns null when the potion pool is empty", () => {
      using _poolSpy = vi.spyOn(cardPools, "getStandardPotionPoolView").mockReturnValue([]);

      expect(getRandomPotionCard(() => 0)).toBeNull();
    });
  });
});
