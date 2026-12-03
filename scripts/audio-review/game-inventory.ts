import { cardLibrary, companionLibrary, enemyBestiary, getCardKeywords, keywordDefinitions } from "@/lib/game-data";
import {
  cardSounds,
  battleEventSounds,
  uiSounds,
  stingerSounds,
  screenAmbienceSounds,
} from "@/lib/audio/sound-registry";
import { ROUTE_SCREEN_VALUES } from "@/lib/routing/screens";
import { DESTINATIONS } from "@/lib/routing/destinations";
import type { ReviewInventory } from "./core.mjs";

export function getReviewInventory(): ReviewInventory {
  return {
    cards: cardLibrary.map((card) => ({ id: card.id, title: card.title, keywords: getCardKeywords(card) })),
    enemies: enemyBestiary.map(({ id, title, enemyType, abilityIds }) => ({ id, title, enemyType, abilityIds })),
    companions: Object.values(companionLibrary).map(({ id, title }) => ({ id, title })),
    screens: ROUTE_SCREEN_VALUES,
    destinations: Object.values(DESTINATIONS),
    keywords: Object.keys(keywordDefinitions),
    registry: { cardSounds, battleEventSounds, uiSounds, stingerSounds, screenAmbienceSounds },
  };
}
