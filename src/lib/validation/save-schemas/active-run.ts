import type { PersistedPendingReward } from "@/lib/active-run-session/reward-types";
import { keywordDefinitions, type KeywordId } from "@/lib/game-data";
import { TRANSMUTATION_KEYWORD_GROUPS } from "@/lib/game-constants";
import { sanitizeWildwoodBossId, sanitizeWildwoodBossIds } from "@/lib/content-systems/wildwood/bosses";
import { repairShopOfferings, shopItemSlotKey } from "@/lib/active-run-session/shop-offering-repair";
import { emptyInventory } from "@/lib/homestead/inventory";
import { z } from "zod";
import { normalizeActiveRunData } from "../normalize-active-run-data";
import { isRecoverableCard } from "../normalize-persisted-battle-state";
import { BattleCardSchema, parseSavedCard, savedCardArraySchema } from "./battle-card-schemas";
import { GearInstanceArraySchema, GearInstanceSchema, normalizeGearInstanceArray } from "./gear-schemas";
import {
  EncounterCombatTraitArraySchema,
  EncounterRewardTraitArraySchema,
  LabyrinthMapSchema,
  LabyrinthPendingNodeSchema,
} from "./labyrinth-schemas";
import { PersistedBattleStateSchema } from "./persisted-battle-state";
import { repairRunHistory, RunProgressSchema } from "./run-progress";
import {
  ContentSystemIdSchema,
  DestinationArraySchema,
  EnemyTypeSchema,
  MaterialIdSchema,
  MaterialInventorySchema,
} from "./schema-enums";
import { deduplicatedStringArraySchema, parseValidEntries, savedStringArraySchema } from "./validation-utils";

const KnownKeywordSchema = z.custom<KeywordId>(
  (value) => typeof value === "string" && Object.hasOwn(keywordDefinitions, value),
);

const MysteryEffectSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("addCard"), cardId: z.string() }),
  z.object({
    kind: z.literal("chooseCard"),
    tag: z.preprocess((value) => (value === "" ? undefined : value), KnownKeywordSchema.optional().catch(undefined)),
  }),
  z.object({
    kind: z.literal("healHealth"),
    amount: z.number().int().nonnegative().catch(0),
  }),
  z.object({ kind: z.literal("gainGold"), amount: z.number().int().nonnegative().catch(0) }),
  z.object({ kind: z.literal("gainXP"), keyword: KnownKeywordSchema, amount: z.number().int().nonnegative().catch(0) }),
  z.object({ kind: z.literal("gainTrinket"), trinketId: z.string() }),
  z.object({ kind: z.literal("gainRandomGear") }),
  z.object({ kind: z.literal("gainGeneratedGear"), baseItemId: z.string(), astral: z.literal(true).optional() }),
  z.object({
    kind: z.literal("gainMaterial"),
    material: MaterialIdSchema,
    amount: z.number().int().nonnegative().catch(0),
  }),
]);

const MysteryChoicePersistSchema = z.object({
  label: z.string(),
  effects: z.array(z.unknown()).transform((effects) =>
    parseValidEntries(effects, MysteryEffectSchema, {
      path: "mystery.effects",
      message: "malformed Mystery effect was dropped",
    }),
  ),
});

const MysteryEventPersistSchema = z.object({
  id: z.string(),
  title: z.string(),
  art: z.string(),
  narrative: z.string(),
  choices: z.array(MysteryChoicePersistSchema).min(1),
});

const MysteryVisitObjectSchema = z.object({
  event: MysteryEventPersistSchema,
  chosenChoice: MysteryChoicePersistSchema.nullable().catch(null),
  cardChoices: savedCardArraySchema("mysteryVisit.cardChoices").nullable().catch(null),
  grantedGear: GearInstanceArraySchema.catch(() => []),
  chosenCardId: z.string().nullable().catch(null),
});

const CorruptionResultPersistSchema = z
  .object({
    originalCard: BattleCardSchema,
    corruptedCard: BattleCardSchema,
    transformed: z.boolean(),
    delta: z.union([z.literal(1), z.literal(-1)]),
  })
  .nullable()
  .catch(null);

const WildwoodBossIdListSchema = z.array(z.unknown()).transform((ids) => sanitizeWildwoodBossIds(ids));
const OptionalWildwoodBossIdSchema = z
  .string()
  .nullable()
  .transform((id) => sanitizeWildwoodBossId(id))
  .catch(null);

function createShopObjectSchema<T extends z.ZodRawShape>(shape: T) {
  return z.object({
    ...shape,
    refreshesLeft: z.number().int().nonnegative().catch(0),
    freeRefreshUsed: z.boolean().catch(false),
    firstPurchaseUsed: z.boolean().catch(false),
    purchasedSlotKeys: deduplicatedStringArraySchema(),
  });
}

function repairSavedShopCards(cards: unknown[], purchasedSlotKeys: string[], path: string) {
  // Keep gaps until the shared shelf repair has remapped the original indices.
  const parsed = cards.map((card, index) => parseSavedCard(card, path, index));
  const repaired = repairShopOfferings(
    parsed,
    purchasedSlotKeys,
    (card) => card !== null && isRecoverableCard(card),
    (card, index) => shopItemSlotKey(card!.id, index),
  );
  return {
    cards: repaired.items.filter((card) => card !== null),
    purchasedSlotKeys: repaired.purchasedSlotKeys,
  };
}

const AlchemyVisitObjectSchema = z.object({
  transmutation: z
    .object({
      choices: z.array(
        z.object({
          keyword: KnownKeywordSchema,
          alterations: z.array(
            z.object({
              sourceIndex: z.number().int().nonnegative(),
              source: BattleCardSchema,
              sourceKeyword: KnownKeywordSchema.nullable(),
              result: BattleCardSchema.refine((card) => card.transmuted !== undefined, {
                error: "Transmutation results require a keyword",
              }),
            }),
          ),
        }),
      ),
      sourceIndex: z.number().int().min(0).nullable(),
      source: BattleCardSchema.nullable(),
      keyword: KnownKeywordSchema.nullable(),
      offerIndex: z
        .number()
        .int()
        .min(0)
        .max(TRANSMUTATION_KEYWORD_GROUPS.flat().length - 1)
        .nullable(),
    })
    .optional()
    .catch(undefined),
  offers: savedCardArraySchema("alchemyVisit.offers"),
  result: BattleCardSchema.nullable(),
  original: BattleCardSchema.nullable(),
  completed: z.boolean(),
});

const ShopObjectSchema = createShopObjectSchema({
  cards: z.array(z.unknown()),
  removeUsed: z.boolean().catch(false),
}).transform((state) => ({
  ...state,
  ...repairSavedShopCards(state.cards, state.purchasedSlotKeys, "shopState.cards"),
}));

const AlchemistObjectSchema = createShopObjectSchema({
  potions: z.array(z.unknown()),
  brewOffers: savedCardArraySchema("alchemistState.brewOffers").catch(() => []),
  brewUsed: z.boolean().catch(false),
  mixUsed: z.boolean().catch(false),
  distillUsed: z.boolean().catch(false),
}).transform((state) => {
  const repaired = repairSavedShopCards(state.potions, state.purchasedSlotKeys, "alchemistState.potions");
  return { ...state, potions: repaired.cards, purchasedSlotKeys: repaired.purchasedSlotKeys };
});

const TrinketShopObjectSchema = createShopObjectSchema({
  trinketIds: z.array(z.unknown()),
}).transform((state) => {
  const ids = state.trinketIds.map((id) => (typeof id === "string" ? id : null));
  const repaired = repairShopOfferings(
    ids,
    state.purchasedSlotKeys,
    (id) => id !== null,
    (id, index) => shopItemSlotKey(id!, index),
  );
  return {
    ...state,
    trinketIds: repaired.items.filter((id) => id !== null),
    purchasedSlotKeys: repaired.purchasedSlotKeys,
  };
});

const EquipmentShopObjectSchema = createShopObjectSchema({
  gear: GearInstanceArraySchema,
});

const WildwoodDraftObjectSchema = z.object({
  phase: z.enum(["draft", "battle", "reward", "removal"]),
  draftChoices: savedCardArraySchema("wildwoodDraft.draftChoices"),
  remainingBossIds: WildwoodBossIdListSchema,
  previousBossId: OptionalWildwoodBossIdSchema,
  currentBossId: OptionalWildwoodBossIdSchema,
  currentCombatTraitIds: EncounterCombatTraitArraySchema.catch(() => []),
  currentRewardTraitIds: EncounterRewardTraitArraySchema.catch(() => []),
});
const WildwoodDraftStateSchema = WildwoodDraftObjectSchema.nullable().catch(null);

const PersistedPendingRewardBaseSchema = {
  companionChoiceIds: savedStringArraySchema().catch(() => []),
  selectedId: z.string().nullable().catch(null),
  gold: z.number().int().nonnegative().catch(0),
  materials: MaterialInventorySchema.catch(() => emptyInventory()),
  destinations: DestinationArraySchema,
  selectedBossId: z.string().nullable().catch(null),
  lastVictoryEnemyType: EnemyTypeSchema.nullable().catch(null),
  lastVictoryContentSystem: ContentSystemIdSchema.nullable().catch(null),
};

function createChoicePendingRewardSchema(rewardType: "card" | "boon" | "trinket") {
  return z.object({
    rewardType: z.literal(rewardType),
    choiceIds: savedStringArraySchema(),
    ...PersistedPendingRewardBaseSchema,
  });
}

const PersistedPendingRewardUnionSchema = z.discriminatedUnion("rewardType", [
  createChoicePendingRewardSchema("card"),
  createChoicePendingRewardSchema("boon"),
  createChoicePendingRewardSchema("trinket"),
  z.object({
    rewardType: z.literal("gear"),
    // Empty or repaired choices still carry shared Gold/Materials and bonus
    // cards. Reward restoration decides whether the bundle has value to keep.
    gearChoices: z.preprocess(
      normalizeGearInstanceArray,
      z.array(GearInstanceSchema).catch(() => []),
    ),
    ...PersistedPendingRewardBaseSchema,
  }),
]) satisfies z.ZodType<PersistedPendingReward>;

const PersistedRunActivitySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("battle"), data: z.object({ battleState: PersistedBattleStateSchema }) }),
  z.object({ kind: z.literal("rewards"), data: PersistedPendingRewardUnionSchema }),
  z.object({
    kind: z.literal("destination"),
    data: z.object({
      destinations: DestinationArraySchema,
      selectedBossId: z.string().nullable().catch(null),
      lastVictoryEnemyType: EnemyTypeSchema.nullable().catch(null),
      lastVictoryContentSystem: ContentSystemIdSchema.nullable().catch(null),
    }),
  }),
  z.object({ kind: z.literal("shop"), data: ShopObjectSchema }),
  z.object({ kind: z.literal("alchemist"), data: AlchemistObjectSchema }),
  z.object({ kind: z.literal("trinket-shop"), data: TrinketShopObjectSchema }),
  z.object({ kind: z.literal("equipment-shop"), data: EquipmentShopObjectSchema }),
  z.object({ kind: z.literal("mystery"), data: MysteryVisitObjectSchema.nullable().catch(null) }),
  z.object({ kind: z.literal("corruption"), data: CorruptionResultPersistSchema }),
  z.object({ kind: z.literal("campfire"), data: AlchemyVisitObjectSchema }),
  z.object({ kind: z.literal("transmutation"), data: AlchemyVisitObjectSchema }),
  z.object({ kind: z.literal("draft-deck") }),
  z.object({ kind: z.literal("difficulty-select") }),
  z.object({ kind: z.literal("labyrinth-map") }),
  z.object({ kind: z.literal("wildwood-removal") }),
]);

const ActiveRunDataObjectSchema = z.object({
  ...RunProgressSchema.shape,
  // Keep deck positions until visit references have been repaired. Invalid
  // entries are removed by normalizeActiveRunData after indices are remapped.
  runDeck: z
    .array(z.unknown())
    .transform((cards) => cards.map((card, index) => parseSavedCard(card, "runDeck", index))),
  labyrinthMap: LabyrinthMapSchema.nullable().catch(null),
  labyrinthPendingNode: LabyrinthPendingNodeSchema,
  activeLabyrinthModifiers: EncounterCombatTraitArraySchema,
  activeLabyrinthRewardModifiers: EncounterRewardTraitArraySchema,
  wildwoodDraft: WildwoodDraftStateSchema,
  starterDraftChoices: savedCardArraySchema("starterDraftChoices").nullable().catch(null),
  activity: PersistedRunActivitySchema,
});

export type ValidatedActiveRunData = z.output<typeof ActiveRunDataObjectSchema>;

export const ActiveRunDataSchema = z
  .preprocess(repairRunHistory, ActiveRunDataObjectSchema)
  .transform(normalizeActiveRunData)
  .refine(
    (data) =>
      data.contentSystemType !== "labyrinth" ||
      data.labyrinthMap !== null ||
      (data.characterId === "wildcard" && data.starterDraftChoices !== null && data.activity.kind === "draft-deck"),
    { error: "Labyrinth runs require a valid labyrinth map or an unfinished Wildcard starter draft" },
  )
  .refine((data) => data.contentSystemType !== "wildwood" || data.wildwoodDraft !== null, {
    error: "Wildwood Draft runs require versioned mode state",
  });

export type ParsedActiveRunData = z.output<typeof ActiveRunDataSchema>;
