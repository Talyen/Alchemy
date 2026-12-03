import { z } from "zod";
import {
  CompanionIdSchema,
  PositiveAmountSchema,
  defineAmountEffect,
  defineFlagEffect,
  defineRangedEffect,
} from "./shared-schemas";

export const SIMPLE_EFFECT_DEFINITIONS = [
  z.object({
    kind: z.literal("summon-companion"),
    companionId: CompanionIdSchema,
  }),
  defineAmountEffect("companion-action"),
  defineRangedEffect("random-draw"),
  z.object({
    kind: z.literal("gain-gold"),
    amount: PositiveAmountSchema,
    ifEnemyStunned: z.boolean().optional(),
  }),
  z.object({
    kind: z.literal("wish"),
    amount: PositiveAmountSchema,
    companionIfAbsent: z.boolean().optional(),
  }),
  defineAmountEffect("draw-cards"),
  defineFlagEffect("halve-next-enemy-attack"),
  defineAmountEffect("weaken-next-hit"),
  defineFlagEffect("next-hit-crit"),
  defineFlagEffect("next-hit-leech"),
  defineFlagEffect("play-next-card-twice"),
  defineFlagEffect("next-hit-poison"),
  defineFlagEffect("next-archery-free"),
  z.object({
    kind: z.literal("dodge-next-attack"),
    probability: z.number().min(0).max(1).optional(),
    companionFollows: z.boolean().optional(),
  }),
  defineAmountEffect("trap-enemy-attack"),
  z.object({ kind: z.literal("draw-keyword-card"), keyword: z.literal("forge") }),
  z.object({ kind: z.literal("choose-discard-card"), keyword: z.literal("burn") }),
] as const;
