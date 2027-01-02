import { z } from "zod";
import { BattleCardEffectSchema, type BattleCardEffect } from "@/lib/game-data";
import { DAMAGE_EFFECT_DEFINITIONS } from "@/lib/game-data/effects/damage-schemas";
import { SavedKeywordArraySchema } from "./battle-card-schemas";
import { createUniqueGearBattleState } from "@/lib/battle";
import { parseValidEntries } from "./validation-utils";

// Echoes can capture a payment from the live battle larger than an authored card magnitude.
const capturedDamageSchema = DAMAGE_EFFECT_DEFINITIONS[0].safeExtend({
  amount: z.int().nonnegative(),
}) as z.ZodType<Extract<BattleCardEffect, { kind: "damage" }>>;
const echoCardSchema = z
  .looseObject({
    id: z.string(),
    title: z.string(),
    art: z.string(),
    cost: z.number().nonnegative(),
    descriptionLines: z.array(z.string()),
    effects: z.array(z.union([capturedDamageSchema, BattleCardEffectSchema])),
    tags: SavedKeywordArraySchema.optional().catch(undefined),
  })
  .transform(({ tags, ...card }) => ({ ...card, ...(tags === undefined ? {} : { tags }) }));

const ready = z.boolean().catch(false);
const cardUid = z.number().int().nonnegative().nullable().catch(null);

export const UniqueGearBattleStateSchema = z
  .object({
    everkeenReady: ready,
    viperReady: ready,
    wildheartReady: ready,
    knightsAnswerReady: ready,
    wrenflightActive: ready,
    wardbreakerPurgeUsed: ready,
    finalSparkUsed: ready,
    lastArcheryUid: cardUid,
    returningFlightUids: z
      .array(z.unknown())
      .transform((entries) => parseValidEntries(entries, z.number().int().nonnegative()))
      .catch(() => []),
    archeryEchoes: z
      .array(z.unknown())
      .transform((entries) =>
        parseValidEntries(entries, echoCardSchema, {
          path: "uniqueGear.archeryEchoes",
          message: "malformed Archery echo was dropped",
        }),
      )
      .catch(() => []),
  })
  .catch(() => ({ ...createUniqueGearBattleState(), archeryEchoes: [] }));
