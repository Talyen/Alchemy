import { resolveLootWeights } from "@/lib/loot";
import {
  cardLibrary,
  characters,
  companionLibrary,
  computeTalentEffects,
  getCardKeywordView,
  getOfferableCardPoolView,
  getTalentTreeKeywordIds,
  trinketLibrary,
  type BattleCard,
  type CharacterId,
} from "@/lib/game-data";
import { effectsForInstance, generateLootGearChoices, gearBaseItemList } from "@/lib/gear";
import { gearAffixList } from "@/lib/gear/affix-catalog";
import { effectsForAffixRolls } from "@/lib/gear/affixes";
import { createEmptyGearEffectManifest } from "@/lib/gear/gear-effect-manifest";
import { createRunStreamRng, sampleItems } from "@/lib/rng";
import { buildClassSimDeck, cardMatchesAffinity, insertCardIntoDeck, removeCardIdFromDeck } from "./class-deck";
import { companionIdsFromDeck, removeCompanionSummonFromDeck } from "./companion-deck";
import { SIM_GEAR_ROLL_DEPTH, SIM_GEAR_ROLL_SOURCE } from "./gear-preset";
import {
  balanceScenarioSeed,
  BOON_GAUNTLET,
  gauntletDepthDeltaFor,
  IN_CLASS_CARD_GAUNTLET,
  reportCharacterIds,
  REPORT_TIERS,
  type ReportTier,
} from "./report-catalog";
import type { PairedTierRow } from "./report-model";
import type { ReportRunOptions } from "./report-options";
import { runPairedSweep, type PairedSweepGroup } from "./report-sweep-runner";
import {
  buildPresetUnlockedTalents,
  combatTalentsInPoolOrder,
  talentsInTreeOrder,
  withTalent,
  withoutTalent,
} from "./talent-preset";

export { IN_CLASS_CARD_GAUNTLET };
export { buildBalanceBatchConfig } from "./report-sweep-runner";

function buildRandomDeck(seed: number, size = 10): BattleCard[] {
  return sampleItems(getOfferableCardPoolView(), size, createRunStreamRng(seed, "world"));
}

// Deck generation can have a different seed namespace. Only the fight identity
// is shared between the baseline and every variant at a gauntlet stop.
function* gauntletFights(
  tier: ReportTier,
  characterId: CharacterId,
  namespace: string,
  gauntlet: ReadonlyArray<{ enemyId: string; depthDelta: number }> = BOON_GAUNTLET,
  ...seedSuffix: number[]
) {
  for (const { enemyId, depthDelta } of gauntlet) {
    const depth = tier.depthOffset + depthDelta;
    const seed = balanceScenarioSeed(namespace, tier.preset, characterId, enemyId, depth, ...seedSuffix);
    yield { characterId, enemyId, depth, preset: tier.preset, seed };
  }
}

export function* trinketGroups(options: ReportRunOptions): Iterable<PairedSweepGroup> {
  for (const tier of REPORT_TIERS) {
    for (const characterId of reportCharacterIds()) {
      for (const fight of gauntletFights(tier, characterId, "boon-fight")) {
        const deckSeed = balanceScenarioSeed("boon-deck", tier.preset, characterId, fight.enemyId, fight.depth);
        const shared = { ...fight, deck: buildRandomDeck(deckSeed), iterations: options.pairedIterations };
        yield {
          reference: { ...shared, trinketIds: [] },
          variants: trinketLibrary.map((trinket) => ({
            id: trinket.id,
            scenario: { ...shared, trinketIds: [trinket.id] },
          })),
        };
      }
    }
  }
}

export function runTrinketSweep(options: ReportRunOptions): PairedTierRow[] {
  return runPairedSweep(options, trinketGroups(options));
}

export function* isolatedCardGroups(options: ReportRunOptions, enemyId: string): Iterable<PairedSweepGroup> {
  const ids = reportCharacterIds();
  const depthDelta = gauntletDepthDeltaFor(enemyId);
  const iterations = Math.min(
    options.pairedIterations,
    Math.max(options.mode === "quick" ? 3 : 1, Math.floor(options.iterations / 10) || 1),
  );
  for (const tier of REPORT_TIERS) {
    for (let index = 0; index < options.cardDeckSamples; index += 1) {
      const characterId = ids[index % ids.length] ?? ids[0];
      if (!characterId) continue;
      const deckSeed = balanceScenarioSeed("card-isolated-deck", tier.preset, enemyId, index);
      const seed = balanceScenarioSeed("card-isolated-fight", tier.preset, characterId, enemyId, index);
      const shared = {
        characterId,
        enemyId,
        depth: tier.depthOffset + depthDelta,
        preset: tier.preset,
        seed,
        trinketIds: [],
        iterations,
      };
      const baseDeck = buildRandomDeck(deckSeed, 10);
      const baseIds = new Set(baseDeck.map((card) => card.id));
      yield {
        reference: { ...shared, deck: baseDeck },
        variants: cardLibrary.map((card) => {
          if (baseIds.has(card.id)) {
            return {
              id: card.id,
              scenario: { ...shared, deck: removeCardIdFromDeck(baseDeck, card.id) },
              referenceSide: "treatment" as const,
            };
          }
          return {
            id: card.id,
            scenario: { ...shared, deck: [...baseDeck.slice(0, 9), card] },
            referenceSide: "baseline" as const,
          };
        }),
      };
    }
  }
}

export function runCardSweepIsolated(options: ReportRunOptions, enemyId: string): PairedTierRow[] {
  return runPairedSweep(options, isolatedCardGroups(options, enemyId));
}

export function* inClassCardGroups(options: ReportRunOptions): Iterable<PairedSweepGroup> {
  const iterations = Math.min(
    options.pairedIterations,
    Math.max(options.mode === "quick" ? 3 : 1, Math.floor(options.iterations / 5) || 1),
  );
  for (const tier of REPORT_TIERS) {
    for (const characterId of reportCharacterIds()) {
      const deckSeed = balanceScenarioSeed("card-in-class-deck", tier.preset, characterId);
      const affinity = characters[characterId].keywords;
      const baseDeck = buildClassSimDeck(characterId, tier.preset, deckSeed);
      const baseDeckIds = new Set(baseDeck.map((card) => card.id));
      const variants = cardLibrary
        .filter(
          (card) =>
            characterId === "wildcard" || getCardKeywordView(card).length === 0 || cardMatchesAffinity(card, affinity),
        )
        .map((card) => {
          const present = baseDeckIds.has(card.id);
          return {
            id: card.id,
            deck: present ? removeCardIdFromDeck(baseDeck, card.id) : insertCardIntoDeck(baseDeck, card),
            referenceSide: present ? ("treatment" as const) : ("baseline" as const),
          };
        });
      for (const fight of gauntletFights(tier, characterId, "card-in-class-fight", IN_CLASS_CARD_GAUNTLET)) {
        const shared = { ...fight, trinketIds: [], iterations };
        yield {
          reference: { ...shared, deck: baseDeck },
          variants: variants.map(({ id, deck, referenceSide }) => ({
            id,
            scenario: { ...shared, deck },
            referenceSide,
          })),
        };
      }
    }
  }
}

export function runCardSweepInClass(options: ReportRunOptions): PairedTierRow[] {
  return runPairedSweep(options, inClassCardGroups(options));
}

export function* talentGroups(options: ReportRunOptions): Iterable<PairedSweepGroup> {
  for (const tier of REPORT_TIERS) {
    for (const characterId of reportCharacterIds()) {
      const deckSeed = balanceScenarioSeed("talent-deck", tier.preset, characterId);
      const keywords = characters[characterId].keywords;
      const unlocked = buildPresetUnlockedTalents(keywords, tier.preset);
      const talents = keywords.flatMap((keyword) => combatTalentsInPoolOrder(keyword));
      const deck = buildClassSimDeck(characterId, tier.preset, deckSeed);
      const baseEffects = computeTalentEffects(unlocked);
      const talentSpecs = talents.map((talent) => {
        const isUnlocked = (unlocked[talent.keywordId] ?? []).includes(talent.id);
        const variantEffects = computeTalentEffects(
          isUnlocked ? withoutTalent(unlocked, talent) : withTalent(unlocked, talent),
        );
        return { talent, isUnlocked, variantEffects };
      });
      for (const fight of gauntletFights(tier, characterId, "talent-fight")) {
        const shared = { ...fight, deck, iterations: options.pairedIterations };
        yield {
          reference: { ...shared, talentEffects: baseEffects },
          variants: talentSpecs.map(({ talent, isUnlocked, variantEffects }) => ({
            id: talent.id,
            scenario: { ...shared, talentEffects: variantEffects },
            referenceSide: isUnlocked ? ("treatment" as const) : ("baseline" as const),
          })),
        };
      }
    }
  }
}

export function runTalentSweep(options: ReportRunOptions): PairedTierRow[] {
  return runPairedSweep(options, talentGroups(options));
}

const TALENT_TREE_GAUNTLET = [
  ...BOON_GAUNTLET,
  { enemyId: "frostwarden", depthDelta: 7 },
  { enemyId: "blight-treant", depthDelta: 7 },
] as const;

// Full-tree sensitivity probes deliberately hold the talent-point HP budget fixed.
// Trees without an affinity hero use a synthetic Wildcard deck with keyword cards.
export function* talentTreeGroups(options: ReportRunOptions, measure: "tree" | "member"): Iterable<PairedSweepGroup> {
  const pool = getOfferableCardPoolView();
  for (const tier of REPORT_TIERS) {
    for (const keyword of getTalentTreeKeywordIds()) {
      const talents = combatTalentsInPoolOrder(keyword);
      const allTalents = talentsInTreeOrder(keyword);
      const unlocked = { [keyword]: allTalents.map((talent) => talent.id) };
      const fullEffects = computeTalentEffects(unlocked);
      const emptyEffects = computeTalentEffects({});
      const heroes = reportCharacterIds().filter((id) => characters[id].keywords.includes(keyword));
      if (heroes.length === 0) heroes.push("wildcard");
      for (const characterId of heroes) {
        for (let deckIndex = 0; deckIndex < options.deckSeeds; deckIndex += 1) {
          const deckSeed = balanceScenarioSeed("talent-tree-deck", tier.preset, keyword, characterId, deckIndex);
          let deck = buildClassSimDeck(characterId, tier.preset, deckSeed);
          if (characterId === "wildcard") {
            const keywordCards = sampleItems(
              pool.filter((card) => getCardKeywordView(card).includes(keyword)),
              5,
              createRunStreamRng(deckSeed, "world"),
            );
            const chosen = new Set(keywordCards.map((card) => card.id));
            deck = [...keywordCards, ...deck.filter((card) => !chosen.has(card.id))].slice(0, deck.length);
          }
          const variants =
            measure === "tree"
              ? [{ id: keyword, talentEffects: emptyEffects }]
              : talents.map((talent) => ({
                  id: talent.id,
                  talentEffects: computeTalentEffects(withoutTalent(unlocked, talent)),
                }));
          for (const scenario of TALENT_TREE_GAUNTLET) {
            const depth = tier.depthOffset + scenario.depthDelta;
            const shared = {
              characterId,
              enemyId: scenario.enemyId,
              depth,
              preset: tier.preset,
              seed: balanceScenarioSeed(
                "talent-tree-fight",
                tier.preset,
                keyword,
                characterId,
                deckIndex,
                scenario.enemyId,
                depth,
              ),
              deck,
              iterations: options.pairedIterations,
            };
            yield {
              reference: { ...shared, talentEffects: fullEffects },
              variants: variants.map(({ id, talentEffects }) => ({
                id,
                scenario: { ...shared, talentEffects },
                referenceSide: "treatment" as const,
              })),
            };
          }
        }
      }
    }
  }
}

export function runTalentTreeSweep(options: ReportRunOptions, measure: "tree" | "member"): PairedTierRow[] {
  return runPairedSweep(options, talentTreeGroups(options, measure));
}

export function* companionGroups(options: ReportRunOptions): Iterable<PairedSweepGroup> {
  const summons = cardLibrary.flatMap((card) => {
    const companionId = companionIdsFromDeck([card])[0];
    return companionId ? [{ card, companionId }] : [];
  });
  for (const tier of REPORT_TIERS) {
    for (const characterId of reportCharacterIds()) {
      const deckSeed = balanceScenarioSeed("companion-deck", tier.preset, characterId);
      const classKeywords = characters[characterId].keywords;
      const deck = buildClassSimDeck(characterId, tier.preset, deckSeed);
      const deckCompanions = new Set(companionIdsFromDeck(deck));
      const specs = summons.flatMap(({ card, companionId }) => {
        if (!(companionId in companionLibrary)) return [];
        if (
          !classKeywords.includes("companion") &&
          !deckCompanions.has(companionId) &&
          !cardMatchesAffinity(card, classKeywords)
        )
          return [];
        const baselineDeck = removeCompanionSummonFromDeck(deck, companionId);
        const alreadyInDeck = deckCompanions.has(companionId);
        return [{ companionId, baselineDeck, treatmentDeck: insertCardIntoDeck(baselineDeck, card), alreadyInDeck }];
      });
      const absent: typeof specs = [];
      const present: typeof specs = [];
      for (const spec of specs) (spec.alreadyInDeck ? present : absent).push(spec);
      for (const fight of gauntletFights(tier, characterId, "companion-fight")) {
        const shared = { ...fight, iterations: options.pairedIterations };
        if (absent.length > 0) {
          yield {
            reference: { ...shared, deck },
            variants: absent.map(({ companionId, treatmentDeck }) => ({
              id: companionId,
              scenario: { ...shared, deck: treatmentDeck },
            })),
          };
        }
        for (const { companionId, baselineDeck, treatmentDeck } of present) {
          yield {
            reference: { ...shared, deck: baselineDeck },
            variants: [{ id: companionId, scenario: { ...shared, deck: treatmentDeck } }],
          };
        }
      }
    }
  }
}

export function runCompanionSweep(options: ReportRunOptions): PairedTierRow[] {
  return runPairedSweep(options, companionGroups(options));
}

export function* gearGroups(options: ReportRunOptions): Iterable<PairedSweepGroup> {
  const lootWeights = resolveLootWeights({
    source: SIM_GEAR_ROLL_SOURCE,
    progress: { depth: SIM_GEAR_ROLL_DEPTH, highestCompletedDifficulty: null },
  });
  const emptyOwnedUniques = new Set<string>();
  const simGearId = () => "sim-gear";
  for (const tier of REPORT_TIERS) {
    for (const characterId of reportCharacterIds()) {
      const keywords = characters[characterId].keywords;
      const deckSeed = balanceScenarioSeed("gear-deck", tier.preset, characterId);
      const deck = buildClassSimDeck(characterId, tier.preset, deckSeed);
      for (const fight of gauntletFights(tier, characterId, "gear-fight")) {
        const shared = { ...fight, deck, iterations: options.pairedIterations };
        const variants = gearBaseItemList.flatMap((item) => {
          const matches =
            keywords.length === 0 ||
            item.affinityKeywords.length === 0 ||
            item.affinityKeywords.some((keyword) => keywords.includes(keyword));
          if (!matches) return [];
          const rng = createRunStreamRng(fight.seed, "rewards");
          const instance = generateLootGearChoices(
            1,
            rng,
            lootWeights,
            emptyOwnedUniques,
            [item.id],
            false,
            simGearId,
            keywords,
          )[0];
          return [
            {
              id: item.id,
              scenario: {
                ...shared,
                gearEffects: instance ? effectsForInstance(instance) : createEmptyGearEffectManifest(),
              },
            },
          ];
        });
        yield { reference: { ...shared, gearEffects: createEmptyGearEffectManifest() }, variants };
      }
    }
  }
}

export function runGearSweep(options: ReportRunOptions): PairedTierRow[] {
  return runPairedSweep(options, gearGroups(options));
}

export function* affixGroups(options: ReportRunOptions): Iterable<PairedSweepGroup> {
  for (const tier of REPORT_TIERS) {
    const tierAffixes = gearAffixList.map((affix) => {
      const rarity = affix.uniqueOnly ? "unique" : tier.preset === "late" ? "astral" : "basic";
      const range = affix.roll[rarity];
      const value = Math.round((range.min + range.max) / 2);
      return { id: affix.id, gearEffects: effectsForAffixRolls([{ id: affix.id, value }], rarity) };
    });
    for (const characterId of reportCharacterIds()) {
      for (let deckIndex = 0; deckIndex < options.deckSeeds; deckIndex += 1) {
        const deck = buildClassSimDeck(
          characterId,
          tier.preset,
          balanceScenarioSeed("affix-deck", tier.preset, characterId, deckIndex),
        );
        for (const fight of gauntletFights(tier, characterId, "affix-fight", BOON_GAUNTLET, deckIndex)) {
          const shared = { ...fight, deck, iterations: options.pairedIterations };
          yield {
            reference: { ...shared, gearEffects: createEmptyGearEffectManifest() },
            variants: tierAffixes.map(({ id, gearEffects }) => ({ id, scenario: { ...shared, gearEffects } })),
          };
        }
      }
    }
  }
}

export function runAffixSweep(options: ReportRunOptions): PairedTierRow[] {
  return runPairedSweep(options, affixGroups(options));
}
