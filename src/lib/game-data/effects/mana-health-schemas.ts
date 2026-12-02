import { z } from "zod";
import { PositiveAmountSchema, defineAmountEffect } from "./shared-schemas";

export const MANA_HEALTH_EFFECT_DEFINITIONS = [
  z.strictObject({
    kind: z.literal("restore-mana"),
    amount: PositiveAmountSchema,
    allowOverflow: z.boolean().optional(),
  }),
  defineAmountEffect("lose-mana"),
  defineAmountEffect("gain-max-mana"),
  defineAmountEffect("lose-max-mana"),
  defineAmountEffect("heal"),
  defineAmountEffect("lose-health"),
  defineAmountEffect("heal-from-cleansed-bleed"),
  defineAmountEffect("heal-after-damage"),
  defineAmountEffect("reserve-mana"),
  z
    .object({
      kind: z.literal("spend-card-resource"),
      resource: z.enum(["forge", "crystal", "gold", "thorns"]),
      amount: PositiveAmountSchema.optional(),
    })
    .refine(({ resource, amount }) => (resource === "thorns") === (amount === undefined)),
] as const;
