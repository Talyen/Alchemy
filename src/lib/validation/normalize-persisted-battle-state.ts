import {
  createEmptyGearEffectManifest,
  GEAR_NUMERIC_EFFECT_KEYS,
  GEAR_CHANCE_EFFECT_KEYS,
  type GearEffectManifest,
} from "@/lib/gear";
import {
  battleSnapshot,
  defaultBattleState,
  expireCcReactions,
  createElementalReactionState,
  restoreDiscardChoice,
  type BattleSnapshot,
} from "@/lib/battle";
import {
  cardById,
  findEnemyAbilityCard,
  enemyById,
  enemyBestiary,
  companionLibrary,
  isEnemyId,
  isMixedPotionCard,
  type BattleCard,
  type BestiaryEntry,
  type EnemyTrait,
  type TalentEffectManifest,
} from "@/lib/game-data";
import { MAX_HAND_SIZE, MIN_MAX_MANA_FLOOR } from "@/lib/game-constants";
import { toSafeNonNegativeInt } from "./save-schemas/validation-utils";
import { isRecord } from "@/lib/utils";
import {
  ENCOUNTER_TRAITS,
  sanitizeEncounterTraitIds,
  sanitizePersistedEnemyTraits,
} from "@/lib/content-systems/encounter-traits";

// Deliberate removals are recorded in TOMBSTONED_CARD_IDS for explicit
// fixtures; load drops every non-live id identically via this single check.
export function isRecoverableCard(card: Pick<BattleCard, "id" | "cost" | "effects" | "descriptionLines">): boolean {
  if (Object.hasOwn(cardById, card.id)) return true;
  return (
    isMixedPotionCard(card) &&
    Number.isInteger(card.cost) &&
    card.cost >= 0 &&
    card.effects.length > 0 &&
    card.descriptionLines.length > 0
  );
}

export function filterLiveCards<T extends Pick<BattleCard, "id" | "cost" | "effects" | "descriptionLines">>(
  cards: readonly T[],
): T[] {
  return cards.filter(isRecoverableCard);
}

function normalizeReactions(saved: unknown): BattleSnapshot["reactions"] {
  const reactions = createElementalReactionState();
  if (!isRecord(saved)) return reactions;
  for (const key of Object.keys(reactions) as Array<keyof typeof reactions>) {
    const value = Object.hasOwn(saved, key) ? saved[key] : undefined;
    if (key === "weakenNextAttack") reactions[key] = value === true;
    else reactions[key] = typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
  }
  // Current-format battles retain already-earned preparation when moving to the new roster.
  const legacyMagnitude = (key: string): number => {
    const value = Object.hasOwn(saved, key) ? saved[key] : undefined;
    return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
  };
  if (!Object.hasOwn(saved, "ruptureDamage")) reactions.ruptureDamage = legacyMagnitude("thunderclapDamage");
  if (!Object.hasOwn(saved, "naturalBurnDamage")) {
    reactions.naturalBurnDamage = Math.min(
      Number.MAX_SAFE_INTEGER,
      legacyMagnitude("wildfireDamage") * 2 + legacyMagnitude("wildfirePendingTickDamage"),
    );
  }
  return reactions;
}

function normalizeGearEffects(saved: Partial<GearEffectManifest> | undefined): GearEffectManifest {
  const result = createEmptyGearEffectManifest();
  for (const key of GEAR_NUMERIC_EFFECT_KEYS) result[key] = clampNonNegative(saved?.[key] ?? 0, 0);
  for (const key of GEAR_CHANCE_EFFECT_KEYS) {
    const values = saved?.[key];
    if (!Array.isArray(values)) continue;
    for (const value of values) {
      if (typeof value === "number" && Number.isFinite(value) && value > 0 && value <= 100) result[key].push(value);
    }
  }
  return result;
}

const isMagnitude = (value: number) => value >= 0 && value < Number.MAX_SAFE_INTEGER;
const isCounter = (value: number) => Number.isSafeInteger(value) && value >= 0;

/** Defaults select known fields and their kinds; each manifest keeps its numeric repair rule. */
function normalizeManifest<T extends object>(
  defaults: T,
  saved: unknown,
  validNumber: (value: number) => boolean,
  ownOnly = false,
): T {
  const fields = saved as Partial<T> | undefined;
  return Object.fromEntries(
    Object.keys(defaults).map((key) => {
      const fallback = defaults[key as keyof T];
      const value = ownOnly && !Object.hasOwn(fields ?? {}, key) ? undefined : fields?.[key as keyof T];
      const valid = Array.isArray(fallback)
        ? Array.isArray(value)
        : typeof fallback === "boolean"
          ? typeof value === "boolean"
          : typeof value === "number" && validNumber(value);
      return [key, valid ? value : fallback];
    }),
  ) as T;
}

function normalizeMagnitudeDictionary(saved: unknown): Record<string, number> {
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return {};
  const entries = Object.entries(saved);
  let kept = 0;
  for (const entry of entries) {
    const value: unknown = entry[1];
    if (typeof value === "number" && value >= 0 && value < Number.MAX_SAFE_INTEGER) entries[kept++] = entry;
  }
  entries.length = kept;
  return Object.fromEntries(entries);
}

function isHealthThresholdReward(value: unknown): value is { threshold: number; amount: number } {
  if (!value || typeof value !== "object") return false;
  const reward = value as Record<string, unknown>;
  return (
    typeof reward.threshold === "number" &&
    reward.threshold > 0 &&
    reward.threshold <= 100 &&
    typeof reward.amount === "number" &&
    reward.amount > 0 &&
    reward.amount < Number.MAX_SAFE_INTEGER
  );
}

function hasFormerTalentEffect(value: unknown, key: string, enabledValue: 1 | true = 1): boolean {
  return isRecord(value) && value[key] === enabledValue;
}

function normalizeTalentEffects(
  defaults: TalentEffectManifest,
  saved: Partial<TalentEffectManifest> | undefined,
): TalentEffectManifest {
  const merged = { ...defaults };
  const writable = merged as Record<keyof TalentEffectManifest, unknown>;
  for (const key of Object.keys(saved ?? {}) as Array<keyof TalentEffectManifest>) {
    if (!Object.hasOwn(defaults, key)) continue;
    const fallback = defaults[key];
    const value = saved![key];
    if (typeof fallback === "number" && !(typeof value === "number" && value >= 0 && value < Number.MAX_SAFE_INTEGER))
      continue;
    if (typeof fallback === "boolean" && typeof value !== "boolean") continue;
    writable[key] = value;
  }
  // Existing active battles record the old Forged Bulwark effect rather than
  // unlocked talent IDs. Carry its ownership into the new effect on resume.
  if (saved && !Object.hasOwn(saved, "blockOnForgeGain") && hasFormerTalentEffect(saved, "forgeOnBlockDepleted"))
    merged.blockOnForgeGain = 1;
  if (
    saved &&
    !Object.hasOwn(saved, "physicalDamageBelowHalfHealthPercent") &&
    hasFormerTalentEffect(saved, "physicalDoubledBelowHalfHealth", true)
  )
    merged.physicalDamageBelowHalfHealthPercent = 50;
  // Older active battles store the former Archery effects instead of talent IDs.
  if (saved && !Object.hasOwn(saved, "archeryArmorRemoval") && hasFormerTalentEffect(saved, "archeryArmorPiercing")) {
    merged.archeryArmorRemoval = 1;
    merged.archeryDamageBonus = 1;
  }
  if (
    saved &&
    !Object.hasOwn(saved, "dodgeChanceWithoutBlock") &&
    hasFormerTalentEffect(saved, "archeryDamageWithoutBlock")
  )
    merged.dodgeChanceWithoutBlock = 15;
  merged.cardHealMultipliers = normalizeMagnitudeDictionary(merged.cardHealMultipliers);
  merged.companionBondLevels = normalizeNonNegativeRecord(defaults.companionBondLevels, merged.companionBondLevels);
  merged.healthThresholdArmor = Array.isArray(merged.healthThresholdArmor)
    ? merged.healthThresholdArmor.filter(isHealthThresholdReward)
    : [];
  merged.healthThresholdBlockOnce = isHealthThresholdReward(merged.healthThresholdBlockOnce)
    ? merged.healthThresholdBlockOnce
    : null;
  merged.leechCardDamageVsLowHealthPercent = clampNonNegative(merged.leechCardDamageVsLowHealthPercent, 0);
  return merged;
}

// Finite values above the safe range can swallow ordinary gains, hits, or decrements.
function clampNonNegative(value: number, fallback: number): number {
  return Number.isFinite(value) && value >= 0 && value < Number.MAX_SAFE_INTEGER ? value : fallback;
}

function normalizeNonNegativeRecord<K extends string>(defaults: Record<K, number>, input: unknown): Record<K, number> {
  return normalizeManifest(defaults, isRecord(input) ? input : {}, isMagnitude);
}

// Module-level catalog snapshot for trait restore; stale under HMR/catalog
// swaps, which is acceptable for load-time repair (fresh import per load).
const traitMetadata = new Map<string, EnemyTrait>();
for (const enemy of enemyBestiary) {
  for (const trait of enemy.traits) traitMetadata.set(trait.id, trait);
}
for (const trait of Object.values(ENCOUNTER_TRAITS)) traitMetadata.set(trait.enemyTrait.id, trait.enemyTrait);

function restoreEnemyTraits(value: unknown, enemy: BestiaryEntry | undefined): EnemyTrait[] {
  if (!Array.isArray(value)) return enemy?.traits ?? [];
  const traits: EnemyTrait[] = [];
  value.forEach((trait: unknown) => {
    if (!trait || typeof trait !== "object" || !("id" in trait) || typeof trait.id !== "string") return;
    // Native traits come from today's enemy; reward benefits cannot become enemy actions.
    if (enemy && sanitizeEncounterTraitIds([trait.id], "combat").length === 0) return;
    const canonical = traitMetadata.get(trait.id);
    if (canonical) traits.push(canonical);
  });
  const uniqueTraits = new Map<string, EnemyTrait>();
  for (const trait of sanitizePersistedEnemyTraits([...(enemy?.traits ?? []), ...traits])) {
    uniqueTraits.set(trait.id, trait);
  }
  return [...uniqueTraits.values()];
}

function isSavedAbilityRoster(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value[0] !== value[1] &&
    value[0] !== value[2] &&
    value[1] !== value[2] &&
    value.every((id: unknown) => typeof id === "string" && Boolean(findEnemyAbilityCard(id)))
  );
}

function normalizeEnemy(input: unknown, defaultEnemy: BattleSnapshot["currentEnemy"]): BattleSnapshot["currentEnemy"] {
  const savedEnemy = isRecord(input) ? input : undefined;
  const catalogEnemy =
    savedEnemy && typeof savedEnemy.id === "string" && isEnemyId(savedEnemy.id) ? enemyById[savedEnemy.id] : undefined;
  const savedAbilityIds = savedEnemy?.abilityIds;
  const abilityIds = isSavedAbilityRoster(savedAbilityIds)
    ? savedAbilityIds
    : (catalogEnemy?.abilityIds ?? defaultEnemy.abilityIds);
  return {
    ...(catalogEnemy ?? defaultEnemy),
    abilityIds,
    traits: restoreEnemyTraits(savedEnemy?.traits, catalogEnemy),
  };
}

function normalizeCombatResources(state: BattleSnapshot, defaults: BattleSnapshot) {
  const positiveOrDefault = (value: number, fallback: number) =>
    Number.isFinite(value) && value > 0 && value < Number.MAX_SAFE_INTEGER ? value : fallback;
  // Negative saved Health is corruption, repaired to maximum. Zero survives
  // for terminal battle resumption (victory / defeat settlement).
  const normalizeHealth = (value: number, fallback: number, maximum: number) =>
    value >= 0 ? Math.min(clampNonNegative(value, fallback), maximum) : maximum;
  const playerMaxHealth = positiveOrDefault(state.playerMaxHealth, defaults.playerMaxHealth);
  const enemyMaxHealth = positiveOrDefault(state.enemyMaxHealth, defaults.enemyMaxHealth);
  return {
    playerDodgeCount: clampNonNegative(state.playerDodgeCount, 0),
    dodgeChanceFromDamage: clampNonNegative(state.dodgeChanceFromDamage, 0),
    roomScalingMultiplier: positiveOrDefault(state.roomScalingMultiplier, defaults.roomScalingMultiplier),
    playerMaxHealth,
    enemyMaxHealth,
    playerHealth: normalizeHealth(state.playerHealth, defaults.playerHealth, playerMaxHealth),
    enemyHealth: normalizeHealth(state.enemyHealth, defaults.enemyHealth, enemyMaxHealth),
    enemyRegeneration: clampNonNegative(state.enemyRegeneration, defaults.enemyRegeneration),
    enemyPhysicalDamageBonus: clampNonNegative(state.enemyPhysicalDamageBonus, defaults.enemyPhysicalDamageBonus),
    // Match SaveDataSchema's live-combat gold rule (Math.round, not floor):
    // a fractional purse must repair to the same integer in both paths.
    gold: toSafeNonNegativeInt(Math.round(state.gold)) ?? defaults.gold,
    mana: clampNonNegative(state.mana, defaults.mana),
    maxMana: Math.max(MIN_MAX_MANA_FLOOR, clampNonNegative(state.maxMana, defaults.maxMana)),
  };
}

function normalizeCardPiles(state: BattleSnapshot, defaults: BattleSnapshot) {
  const piles = ["hand", "pendingHandCards", "deck", "discard", "exhausted"] as const;
  const live = {
    hand: filterLiveCards(state.hand),
    pendingHandCards: filterLiveCards(state.pendingHandCards),
    deck: filterLiveCards(state.deck),
    discard: filterLiveCards(state.discard),
    exhausted: filterLiveCards(state.exhausted),
  };
  // Leave room for every repair and the next draw; oversized saved counters
  // otherwise stop advancing under floating-point arithmetic.
  const maxRetainedUid = Number.MAX_SAFE_INTEGER - piles.reduce((total, pile) => total + live[pile].length, 0) - 2;
  const isUsableUid = (uid: number | undefined): uid is number =>
    typeof uid === "number" && Number.isSafeInteger(uid) && uid >= 0 && uid <= maxRetainedUid;
  const seen = new Set<number>();
  let duplicates: Set<number> | undefined;
  const repairs: Array<{ cards: BattleCard[]; index: number }> = [];
  let highestCardUid = 0;
  for (const pile of piles) {
    const cards = live[pile];
    for (let index = 0; index < cards.length; index++) {
      const uid = cards[index]!.uid;
      if (isUsableUid(uid)) {
        if (!seen.has(uid)) {
          seen.add(uid);
          highestCardUid = Math.max(highestCardUid, uid);
          continue;
        }
        (duplicates ??= new Set()).add(uid);
      } else if (uid === undefined && pile !== "hand" && pile !== "pendingHandCards") {
        // Undrawn cards may have no presentation identity yet; visible cards must.
        continue;
      }
      repairs.push({ cards, index });
    }
  }
  let nextCardUid = Math.max(
    isUsableUid(state.nextCardUid) ? state.nextCardUid : defaults.nextCardUid,
    highestCardUid + 1,
  );
  // Assign above every retained ID, in pile order. filterLiveCards owns the arrays.
  for (const { cards, index } of repairs) cards[index] = { ...cards[index]!, uid: nextCardUid++ };
  const unambiguousUid = (uid: number | null) => (uid !== null && seen.has(uid) && !duplicates?.has(uid) ? uid : null);
  let pendingHandCards = live.pendingHandCards;
  if (live.hand.length > MAX_HAND_SIZE) {
    pendingHandCards = live.hand.splice(MAX_HAND_SIZE);
    for (const card of live.pendingHandCards) pendingHandCards.push(card);
  }
  const returningFlightUids = new Set<number>();
  for (const uid of state.uniqueGear.returningFlightUids) {
    if (unambiguousUid(uid) !== null) returningFlightUids.add(uid);
  }
  return {
    deck: live.deck,
    discard: live.discard,
    exhausted: live.exhausted,
    uniqueGear: {
      ...state.uniqueGear,
      lastArcheryUid: unambiguousUid(state.uniqueGear.lastArcheryUid),
      returningFlightUids: [...returningFlightUids],
    },
    cardsPlayedThisTurn: toSafeNonNegativeInt(state.cardsPlayedThisTurn) ?? 0,
    nextCardUid,
    hand: live.hand,
    pendingHandCards,
  };
}

function normalizeWishChoices(state: BattleSnapshot) {
  const wishOptions = state.wishOptions ? filterLiveCards(state.wishOptions) : null;
  const wishQueue: BattleCard[][] = [];
  for (const choices of state.wishQueue) {
    const options = filterLiveCards(choices);
    if (options.length > 0) wishQueue.push(options);
  }
  if (wishOptions?.length || state.flags.recoveringDiscard) {
    return { wishOptions: wishOptions?.length ? wishOptions : null, wishQueue };
  }
  return { wishOptions: wishQueue.shift() ?? null, wishQueue };
}

function normalizeSurvival(state: BattleSnapshot, saved: DecodedPersistedBattle, defaults: BattleSnapshot) {
  const savedSurvival: { deathsDoorActive?: unknown; deathsDoorUsed?: unknown } = saved;
  // Load-path truncation (not battle Math.round): turn must stay an integer ≥1.
  const turn =
    Number.isFinite(state.turn) && state.turn >= 1 && state.turn < Number.MAX_SAFE_INTEGER
      ? Math.trunc(state.turn)
      : defaults.turn;
  const triggeredTurn = toSafeNonNegativeInt(state.deathsDoorTriggeredTurn);
  return {
    turn,
    deathsDoorActive: savedSurvival.deathsDoorActive === true,
    deathsDoorUsed: savedSurvival.deathsDoorActive === true || savedSurvival.deathsDoorUsed === true,
    deathsDoorGraceTurnsRemaining: toSafeNonNegativeInt(state.deathsDoorGraceTurnsRemaining),
    deathsDoorTriggeredTurn:
      triggeredTurn !== null && triggeredTurn >= 1 && triggeredTurn <= turn ? triggeredTurn : null,
  };
}

/** Structurally decoded fields still contain untrusted manifest/identity records. */
export type DecodedPersistedBattle = Omit<
  Partial<BattleSnapshot>,
  "currentEnemy" | "playerStatuses" | "enemyStatuses" | "flags" | "reactions"
> & {
  currentEnemy?: unknown;
  playerStatuses?: unknown;
  enemyStatuses?: unknown;
  flags?: unknown;
  reactions?: unknown;
};

export function normalizePersistedBattleState(saved: DecodedPersistedBattle): BattleSnapshot {
  // Defaults own the persisted shape; retired fields and runtime dependencies
  // must not survive merely because the wire schema tolerates unknown keys.
  const defaults = battleSnapshot(defaultBattleState());
  const knownSaved: Record<string, unknown> = {};
  for (const key of Object.keys(defaults) as Array<keyof BattleSnapshot>) {
    if (Object.hasOwn(saved, key)) knownSaved[key] = saved[key];
  }
  saved = knownSaved;
  const currentEnemy = normalizeEnemy(saved.currentEnemy, defaults.currentEnemy);
  const savedFlags = isRecord(saved.flags) ? saved.flags : {};
  const merged: BattleSnapshot = {
    ...defaults,
    ...saved,
    encounterBenefits:
      saved.contentSystemType === "labyrinth" && Array.isArray(saved.encounterBenefits)
        ? sanitizeEncounterTraitIds(saved.encounterBenefits, "reward")
        : [],
    trinketEffects: normalizeManifest(defaults.trinketEffects, saved.trinketEffects, isMagnitude),
    gearEffects: normalizeGearEffects(saved.gearEffects),
    talentEffects: normalizeTalentEffects(defaults.talentEffects, saved.talentEffects),
    flags: normalizeManifest(defaults.flags, savedFlags, (value) => isCounter(value) && isMagnitude(value), true),
    reactions: normalizeReactions(saved.reactions),
    uniqueGear: normalizeManifest(defaults.uniqueGear, saved.uniqueGear, isCounter),
    playerStatuses: normalizeNonNegativeRecord(defaults.playerStatuses, saved.playerStatuses),
    enemyStatuses: normalizeNonNegativeRecord(defaults.enemyStatuses, saved.enemyStatuses),
    playerCC: normalizeManifest(defaults.playerCC, saved.playerCC, isCounter),
    enemyCC: normalizeManifest(defaults.enemyCC, saved.enemyCC, isCounter),
    enemyMitigation: normalizeNonNegativeRecord(defaults.enemyMitigation, saved.enemyMitigation),
    pendingTurnStartEffects: Array.isArray(saved.pendingTurnStartEffects)
      ? saved.pendingTurnStartEffects.filter(
          (pulse): pulse is BattleSnapshot["pendingTurnStartEffects"][number] =>
            isRecord(pulse) &&
            typeof pulse.remainingTurns === "number" &&
            Number.isSafeInteger(pulse.remainingTurns) &&
            pulse.remainingTurns >= 1 &&
            Array.isArray(pulse.effects),
        )
      : defaults.pendingTurnStartEffects,
    pendingHandCards: saved.pendingHandCards ?? defaults.pendingHandCards,
    currentEnemy,
    lastEnemyAbilityId:
      typeof saved.lastEnemyAbilityId === "string" && currentEnemy.abilityIds.includes(saved.lastEnemyAbilityId)
        ? saved.lastEnemyAbilityId
        : null,
  };
  merged.reactions = expireCcReactions(merged).reactions;
  // Glacial Surge is now a native flat bonus; saved growth must not stack with it.
  if (currentEnemy.traits.some((trait) => trait.id === "glacial-shell")) merged.enemyStatuses.freezeBonus = 0;
  const companion = merged.activeCompanion;
  const resources = normalizeCombatResources(merged, defaults);
  const survival = normalizeSurvival(merged, saved, defaults);
  const pendingBleedLeechHealing = Math.min(
    clampNonNegative(merged.pendingBleedLeechHealing, 0),
    merged.enemyStatuses.bleed,
  );
  const restored: BattleSnapshot = {
    ...merged,
    ...resources,
    ...normalizeWishChoices(merged),
    ...normalizeCardPiles(merged, defaults),
    ...survival,
    playerHealth: survival.deathsDoorActive ? Math.max(1, resources.playerHealth) : resources.playerHealth,
    pendingBleedLeechHealing,
    pendingEnemyBleedLeechHealing: Math.min(
      clampNonNegative(merged.pendingEnemyBleedLeechHealing, 0),
      merged.playerStatuses.bleed,
    ),
    pendingCardBleedLeechHealing: Math.min(
      pendingBleedLeechHealing,
      clampNonNegative(merged.pendingCardBleedLeechHealing, 0),
    ),
    activeCompanion:
      companion && typeof companion.id === "string" && Object.hasOwn(companionLibrary, companion.id)
        ? companionLibrary[companion.id]
        : null,
  };
  return restoreDiscardChoice(restored, savedFlags.pendingDiscardChoice === true);
}
