import type { DescriptionMessageValue } from "@/lib/game-data";
import type { ReactionId } from "./reaction-definitions";

/** Player-facing rules. The localization extractor enumerates these templates. */
export const REACTION_RULES: Record<ReactionId, Omit<DescriptionMessageValue, "values">> = {
  shatter: {
    id: "battle.reaction.shatter",
    template:
      "Hit a <keyword0>Frozen</keyword0> enemy with <keyword1>Physical</keyword1> to remove its <keyword2>Block</keyword2> and deal {{bonus}} more damage.",
    slots: { keyword0: { keywordId: "freeze" }, keyword1: { keywordId: "physical" }, keyword2: { keywordId: "block" } },
  },
  frostfire: {
    id: "battle.reaction.frostfire",
    template:
      "<keyword0>Freeze</keyword0> an enemy with {{setup}}+ <keyword1>Burn</keyword1> to deal all its <keyword1>Burn</keyword1> at once plus {{bonus}} damage, and remove its <keyword2>Armor</keyword2>.",
    slots: { keyword0: { keywordId: "freeze" }, keyword1: { keywordId: "burn" }, keyword2: { keywordId: "armor" } },
  },
  rupture: {
    id: "battle.reaction.rupture",
    template:
      "Hit a <keyword0>Stunned</keyword0> enemy with <keyword1>Bleed</keyword1> to deal all its <keyword1>Bleed</keyword1> at once plus {{bonus}} damage, and halve its healing for 2 turns.",
    slots: { keyword0: { keywordId: "stun" }, keyword1: { keywordId: "bleed" } },
  },
  toxicShock: {
    id: "battle.reaction.toxic-shock",
    template:
      "<keyword0>Stun</keyword0> an enemy with {{setup}}+ <keyword1>Poison</keyword1> to deal all its <keyword1>Poison</keyword1> at once plus {{bonus}} damage, and halve its next attack.",
    slots: { keyword0: { keywordId: "stun" }, keyword1: { keywordId: "poison" } },
  },
  consecration: {
    id: "battle.reaction.consecration",
    template:
      "Hit a <keyword0>Bleeding</keyword0> enemy with <keyword1>Holy</keyword1> to deal all its <keyword0>Bleed</keyword0> at once and gain <keyword2>Block</keyword2> equal to the hit.",
    slots: { keyword0: { keywordId: "bleed" }, keyword1: { keywordId: "holy" }, keyword2: { keywordId: "block" } },
  },
  venomflash: {
    id: "battle.reaction.venomflash",
    template:
      "Hit an enemy that has {{setup}}+ <keyword0>Poison</keyword0> with <keyword1>Burn</keyword1> to deal all its <keyword0>Poison</keyword0> and <keyword1>Burn</keyword1> at once plus {{bonus}} damage, and Purge 1 benefit.",
    slots: { keyword0: { keywordId: "poison" }, keyword1: { keywordId: "burn" } },
  },
  bloodboil: {
    id: "battle.reaction.bloodboil",
    template:
      "Hit an enemy that has {{setup}}+ <keyword0>Burn</keyword0> with <keyword1>Bleed</keyword1> to deal all its <keyword0>Burn</keyword0> at once, and restore <keyword2>Health</keyword2> equal to its <keyword1>Bleed</keyword1>.",
    slots: { keyword0: { keywordId: "burn" }, keyword1: { keywordId: "bleed" }, keyword2: { keywordId: "health" } },
  },
};
