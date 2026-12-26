import {
  keywordDefinitions,
  harmfulPlayerStatusIds,
  beneficialPlayerStatusIds,
  PLAYER_STATUS_DISPLAY_ORDER,
  ENEMY_STATUS_DISPLAY_ORDER,
  talentPool,
} from "@/lib/game-data";
import { ENEMY_STATUS_IDS_LIST } from "@/lib/validation";
import { ENCOUNTER_TRAITS } from "../content-systems/encounter-traits";
import { EncounterTraitContentSchema } from "./schemas";
import { addDuplicateIssues, collectSchemaIssues, type Collector } from "./utils";

const KNOWN_KEYWORD_IDS = new Set(Object.keys(keywordDefinitions));

export function validateTalents(collector: Collector): void {
  addDuplicateIssues(
    talentPool.map((talent) => talent.id),
    "talents",
    "talent id",
    collector,
  );

  for (const talent of talentPool) {
    if (!KNOWN_KEYWORD_IDS.has(talent.keywordId))
      collector.error("talents", talent.id, `References unknown keyword: ${talent.keywordId}`);
  }
}

function checkDuplicateDisplayOrder(collector: Collector): void {
  if (new Set(PLAYER_STATUS_DISPLAY_ORDER).size !== PLAYER_STATUS_DISPLAY_ORDER.length)
    collector.error("statuses", "player-display-order", "Player status display order contains duplicates");
  if (new Set(ENEMY_STATUS_DISPLAY_ORDER).size !== ENEMY_STATUS_DISPLAY_ORDER.length)
    collector.error("statuses", "enemy-display-order", "Enemy status display order contains duplicates");
}

export function validateKeywordsAndStatuses(collector: Collector): void {
  for (const [id, definition] of Object.entries(keywordDefinitions)) {
    if (definition.id !== id) collector.error("keywords", id, `Keyword record key does not match id ${definition.id}`);
    if (!definition.label || !definition.description || !definition.colorClass || !definition.borderClass)
      collector.error("keywords", id, "Keyword metadata has an empty display field");
  }
  // Harmful player statuses are shared combat effects, so each one must also
  // exist as an enemy status id.
  for (const status of harmfulPlayerStatusIds) {
    if (!ENEMY_STATUS_IDS_LIST.includes(status))
      collector.error("statuses", status, "Harmful player status is not a known harmful status id");
  }
  const harmfulSet = new Set(harmfulPlayerStatusIds);
  const beneficialSet = new Set(beneficialPlayerStatusIds);
  for (const status of harmfulSet) {
    if (beneficialSet.has(status))
      collector.error("statuses", status, "Player status cannot be both harmful and beneficial");
  }
  const classifiedPlayerStatuses = new Set([...harmfulSet, ...beneficialSet]);
  const playerDisplaySet = new Set(PLAYER_STATUS_DISPLAY_ORDER);
  for (const status of classifiedPlayerStatuses) {
    if (!playerDisplaySet.has(status))
      collector.error("statuses", status, "Classified player status is missing from PLAYER_STATUS_DISPLAY_ORDER");
  }
  for (const status of playerDisplaySet) {
    if (!classifiedPlayerStatuses.has(status))
      collector.error("statuses", status, "Player display-order status is not classified as harmful or beneficial");
  }
  const enemyDisplaySet = new Set<string>(ENEMY_STATUS_DISPLAY_ORDER);
  const enemyIdSet = new Set<string>(ENEMY_STATUS_IDS_LIST);
  for (const status of enemyIdSet) {
    if (!enemyDisplaySet.has(status))
      collector.error("statuses", status, "Enemy status is missing from ENEMY_STATUS_DISPLAY_ORDER");
  }
  for (const status of enemyDisplaySet) {
    if (!enemyIdSet.has(status))
      collector.error("statuses", status, "Enemy display-order status is not in ENEMY_STATUS_IDS_LIST");
  }
  checkDuplicateDisplayOrder(collector);
}

type EncounterTraitEntry = (typeof ENCOUNTER_TRAITS)[keyof typeof ENCOUNTER_TRAITS];

export function validateEncounterTraits(
  collector: Collector,
  traits: Record<string, EncounterTraitEntry> = ENCOUNTER_TRAITS,
): void {
  // ID lists derive from this catalog; schema validation owns shape and modes.
  // These cross-field checks protect the identity used to attach battle traits.
  for (const [id, trait] of Object.entries(traits)) {
    collectSchemaIssues(EncounterTraitContentSchema, trait, "encounter-traits", id, collector);
    if (trait.id !== id)
      collector.error("encounter-traits", id, `Encounter trait record key does not match id ${trait.id}`);
    if (trait.enemyTrait.id !== id)
      collector.error("encounter-traits", id, "Encounter trait enemyTrait id does not match definition id");
  }
}
