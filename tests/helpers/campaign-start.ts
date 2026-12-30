import { startRunInDraft } from "@/features/alchemy/run-setup/run/run-start-command";
import { sampleAndApplyDestinationOffer } from "@/features/alchemy/shared/stores/commands/destination-offer-command";
import { CONTENT_SYSTEMS } from "@/lib/content-systems/types";
import type { CharacterId, DifficultyId } from "@/lib/game-data";
import { DEFAULT_CAMPAIGN_DIFFICULTY_ID } from "@/lib/game-constants";
import { mutateRunForTest } from "./run-domain-store-test";

/** A Campaign waiting on its destination choice, without playing the opening battle. */
export function startCampaignAtDestinationForTest(
  characterId: CharacterId = "knight",
  difficultyId: DifficultyId = DEFAULT_CAMPAIGN_DIFFICULTY_ID,
): void {
  mutateRunForTest((draft) => {
    startRunInDraft(
      draft,
      { characterId, contentSystemType: CONTENT_SYSTEMS.CAMPAIGN, difficultyId },
      { discoverDeck: true },
    );
    sampleAndApplyDestinationOffer(draft);
  });
}
