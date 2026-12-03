export const FLAG_DEFINITIONS = {
  vanguardCrestUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  obsidianHammerUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  layeredArmorUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  ironrootArmorUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  eagleEyeUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  huntersBondUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  hawkEyeReady: { default: false as const, secondaryValue: null, lifetime: "until-consumed" },
  killRewardsPaid: { default: false as const, secondaryValue: null, lifetime: "combat" },
  nextHolyCardFree: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  archeryCardsPlayedThisTurn: { default: 0 as const, secondaryValue: 0 as const, lifetime: "player-turn" },
  archerySecondCardActive: { default: false as const, secondaryValue: false as const, lifetime: "player-turn" },
  companionNextAttackBonus: { default: 0 as const, secondaryValue: null, lifetime: "until-consumed" },
  darkRecoveryMana: { default: 0 as const, secondaryValue: null, lifetime: "player-turn" },
  encounterPhysicalUsed: { default: false as const, secondaryValue: true as const, lifetime: "player-turn" },
  encounterHolyUsed: { default: false as const, secondaryValue: true as const, lifetime: "player-turn" },
  encounterNatureUsed: { default: false as const, secondaryValue: true as const, lifetime: "player-turn" },
  encounterWishUsed: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  encounterArcheryUsed: { default: false as const, secondaryValue: true as const, lifetime: "player-turn" },
  secondWindTriggered: { default: false as const, secondaryValue: null, lifetime: "combat" },
  uniqueRepeatActive: { default: false as const, secondaryValue: null, lifetime: "combat" },
  firstBurnCardFreeUsed: { default: false as const, secondaryValue: true as const, lifetime: "combat" },
  firstBurnTrinketDoubledUsed: { default: false as const, secondaryValue: true as const, lifetime: "combat" },

  // Secondary actions may grant, but never spend, this future-card discount.
  nextCardCostReduction: { default: 0 as const, secondaryValue: 0 as const, lifetime: "until-consumed" },

  resonantChimeUsedThisTurn: { default: false as const, secondaryValue: true as const, lifetime: "player-turn" },
  runicQuillUsedThisTurn: { default: false as const, secondaryValue: true as const, lifetime: "player-turn" },
  pendingCinderSkinReaction: { default: false as const, secondaryValue: null, lifetime: "combat" },
  pendingEmberwakeDamage: { default: false as const, secondaryValue: null, lifetime: "combat" },
  pendingDeathgripBlock: { default: false as const, secondaryValue: null, lifetime: "combat" },
  pendingDisruptingPurge: { default: false as const, secondaryValue: null, lifetime: "combat" },
  cinderSkinUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  crackedHaloAttackHitsThisTurn: { default: 0 as const, secondaryValue: null, lifetime: "player-turn" },
  holyRetributionUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  blessedLeechUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  piercingShotUsedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },
  spitefulHealedThisTurn: { default: false as const, secondaryValue: null, lifetime: "player-turn" },

  divineAegisTriggered: { default: false as const, secondaryValue: null, lifetime: "combat" },
  desperateGuardUsed: { default: false as const, secondaryValue: null, lifetime: "combat" },
  gearSecondWindUsed: { default: false as const, secondaryValue: null, lifetime: "combat" },

  gildedSealReady: { default: false as const, secondaryValue: null, lifetime: "until-consumed" },
  nextHitCrit: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  nextPhysicalCrit: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  nextHitLeech: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  playNextCardTwice: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  nextHitPoison: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  nextHitPhysicalBonus: { default: 0 as const, secondaryValue: 0 as const, lifetime: "until-consumed" },
  bankedEmberTickSpent: { default: false as const, secondaryValue: null, lifetime: "combat" },
  nextAttackBlockBypass: { default: 0 as const, secondaryValue: 0 as const, lifetime: "until-consumed" },
  nextStunBuildupBonus: { default: 0 as const, secondaryValue: 0 as const, lifetime: "until-consumed" },
  nextStunAttackBonus: { default: 0 as const, secondaryValue: 0 as const, lifetime: "until-consumed" },
  nextPhysicalDealsBleed: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  nextArcheryCardFree: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  nextNatureCardFree: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  dodgeNextAttack: { default: false as const, secondaryValue: false as const, lifetime: "until-consumed" },
  dodgeNextAttackChance: { default: 0 as const, secondaryValue: 0 as const, lifetime: "until-consumed" },

  goldSpentOnCards: { default: 0 as const, secondaryValue: null, lifetime: "combat" },
  gutPunchReduction: { default: 0 as const, secondaryValue: null, lifetime: "until-consumed" },
  preserveEnemyPoison: { default: false as const, secondaryValue: null, lifetime: "until-consumed" },
  keepBlock: { default: false as const, secondaryValue: null, lifetime: "until-consumed" },
  preventStunOrFreeze: { default: false as const, secondaryValue: null, lifetime: "until-consumed" },
  balmHealing: { default: 0 as const, secondaryValue: null, lifetime: "until-consumed" },
  pendingBalmHealing: { default: 0 as const, secondaryValue: null, lifetime: "combat" },
  reserveMana: { default: 0 as const, secondaryValue: null, lifetime: "player-turn" },
  decoyCompanion: { default: false as const, secondaryValue: null, lifetime: "until-consumed" },
  recoveringDiscard: { default: false as const, secondaryValue: null, lifetime: "until-consumed" },

  enemyAttackDamageReduction: { default: 0 as const, secondaryValue: null, lifetime: "combat" },
  concussionReady: { default: false as const, secondaryValue: null, lifetime: "combat" },
  enemyFirstHitDoubleUsed: { default: false as const, secondaryValue: null, lifetime: "combat" },
  legacyEnemyThornsReady: { default: false as const, secondaryValue: null, lifetime: "combat" },
  enemyBrawlerDamagePenalty: { default: false as const, secondaryValue: null, lifetime: "combat" },
} as const satisfies Record<
  string,
  {
    default: boolean | number;
    secondaryValue: boolean | number | null;
    lifetime: "player-turn" | "combat" | "until-consumed";
  }
>;

type FlagId = keyof typeof FLAG_DEFINITIONS;
export type CombatFlags = {
  [K in FlagId]: (typeof FLAG_DEFINITIONS)[K]["default"] extends boolean ? boolean : number;
};

const INITIAL_FLAG_DEFAULTS = Object.freeze(
  Object.fromEntries(Object.entries(FLAG_DEFINITIONS).map(([key, definition]) => [key, definition.default])),
) as Readonly<CombatFlags>;

export function createInitialFlags(): CombatFlags {
  return { ...INITIAL_FLAG_DEFAULTS };
}

/** Preserve combat-scoped and unspent next-action flags across turn boundaries. */
export function resetTurnFlags(flags: CombatFlags): CombatFlags {
  return { ...flags, ...TURN_FLAG_DEFAULTS };
}

const TURN_FLAG_DEFAULTS = Object.fromEntries(
  Object.entries(FLAG_DEFINITIONS)
    .filter(([, definition]) => definition.lifetime === "player-turn")
    .map(([key, definition]) => [key, definition.default]),
) as Partial<CombatFlags>;
