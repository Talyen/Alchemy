export const GLOBAL_CRIT_CHANCE_PERCENT = 5;

export const PLAYER_DODGE_CHANCE_PERCENT = 5;
export const MAX_PLAYER_DODGE_CHANCE_PERCENT = 75;

export const ENEMY_DODGE_CHANCE_PERCENT = 5;
export const CRIT_MULTIPLIER = 2;
export const BLEED_STATUS_MULTIPLIER = 1;
export const STUN_THRESHOLD_FRACTION = 0.5;
export const FREEZE_THRESHOLD_FRACTION = 0.5;
export const ELEMENTAL_REACTION_DAMAGE_PERCENT = 25;
export const ELEMENTAL_REACTION_MIN_DAMAGE = 1;
export const REACTION_CONFIG = {
  /** Share of maximum Health dealt by the Freeze and Stun reactions. */
  controlBonusFraction: 0.125,
  /** Share of an ordinary enemy's maximum Health; elites and bosses are judged as ordinary enemies. */
  setupHealthFraction: { frostfire: 0.05, toxicShock: 0.05, venomflash: 0.08, bloodboil: 0.08 },
  ruptureHealingMultiplier: 0.5,
  ruptureTurns: 2,
  toxicShockAttackMultiplier: 0.5,
} as const;
// Shared floor for crowd-control trigger thresholds: reduction effects can
// never push a threshold below 10% of max health, so buildup alone cannot
// trigger a skip for free.
export const MIN_CC_THRESHOLD_FRACTION = 0.1;
export const WISH_CHOICE_COUNT = 3;
export const MIN_MAX_MANA_FLOOR = 1;

export const ROOM_SCALING_INCREMENT = 0.07;
export const ELITE_HP_MULTIPLIER = 1.5;
export const BOSS_HEALTH_MULTIPLIER = 2.5;
export const ENEMY_BASE_REGENERATION = 1;
export const ENEMY_BOSS_REGENERATION = 1;

export const FREE_CARD_SENTINEL = 99;

export const LOW_HEALTH_THRESHOLD_PERCENT = 30;
// Full-health gate for Longshot (archery doubled vs unwounded): triggers only
// at 100% HP, unlike the 30% "low health" gates elsewhere.
export const ARCHERY_FULL_HEALTH_THRESHOLD_PERCENT = 100;
export const ARCHERY_LOW_HEALTH_THRESHOLD_PERCENT = 20;
// Physical damage doubles strictly below this share of enemy Health.
export const PHYSICAL_DOUBLED_BELOW_HEALTH_PERCENT = 25;
export const PERCENT_DENOMINATOR = 100;
export const HALF_DIVISOR = 2;

export const LEECH_HEAL_FRACTION = 0.5;

export const BLACKFLETCH_EXECUTE_HEALTH_PERCENT = 30;

export const MIN_DAMAGE_MULTIPLIER = 0.1;
export const GOLD_TROVE_REWARD_MULTIPLIER = 2;

export const CARDS_PER_TURN = 4;

export const DEATHS_DOOR_GRACE_TURNS = 2;
export const PHOENIX_FEATHER_REVIVE_PERCENT = 30;
export const MAX_HAND_SIZE = 7;
export const MAX_PLAYER_HEALTH = 30;
export const MAX_HEALTH_PER_TALENT_POINT = 1;
export const BASE_ENEMY_HEALTH = 30;
export const BASE_PLAYER_MANA = 3;

export const FIGHT_PACING = {
  evenThreshold: 0.1,
  maxDelta: 0.5,
  comebackMin: 0.1,
  comebackMax: 0.2,
  scheduleThreshold: 0.03,
  gapFullScale: 0.1,
  clockMin: 0.1,
  clockMax: 0.2,
  burnFractionAtTarget: 0.5,
  backstopSpan: 4,
  damageRampMaxMultiplier: 3,
  clockByEnemyType: {
    normal: { targetDuration: 7.0, maxRounds: 10 },
    elite: { targetDuration: 12.0, maxRounds: 16 },
    boss: { targetDuration: 20.0, maxRounds: 30 },
  },
  damageRampByEnemyType: {
    normal: { startRound: 7, playerSpan: 4, enemySpan: 6 },
    elite: { startRound: 12, playerSpan: 4, enemySpan: 6 },
    boss: { startRound: 10, playerSpan: 5, enemySpan: 5 },
  },
} as const;

export const CAMPFIRE_HEAL_FRACTION = 0.3;

export const WISH_TRINKET_FORK_PERCENT = 50;

export const BRASS_CENSER_SPLIT_CHANCE_PERCENT = 50;
export const TWINCASTING_SPLIT_CHANCE_PERCENT = 50;
export const SEPTIC_SPLIT_CHANCE_PERCENT = 50;
export const TALENT_CONVERSION_DEFAULT_FRACTION = 0.5;
export const TALENT_CONVERSION_BLEED_FRACTION = 0.25;

export const BATTLE_CONFIG = {
  CC_IMMUNITY_DURATION: 3,
  BASE_CC_DURATION: 1,
  ARMOR_DECAY_AMOUNT: 1,
} as const;

export const POISON_DECAY_PERCENT = 20;
export const CORROSIVE_POISON_THRESHOLD = 5;
export const POISON_GAIN_AMOUNT = 1;
export const BURN_BLEED_MIRROR_CHANCE_PERCENT = 20;
export const STATUS_DECAY_THRESHOLD = 1;
export const MIN_ARMOR_AMOUNT = 0;

export const STATUS_CONFIG = {
  MIN_STACK_AMOUNT: 1,
  CC_NOTICE_STUN: "Stunned",
  CC_NOTICE_FREEZE: "Frozen",
  DODGE_NOTICE: "Dodge",
} as const;

// Separate knobs keep similarly paced rewards independently tunable.
export const REACTIVE_REWARD_CHANCES = {
  luckyFoot: 10,
  feint: 25,
  packWeave: 50,
  wishfulTrinket: 50,
  wishfulAffix: 10,
  riposting: 50,
  bladedance: 25,
} as const;

export const ELEMENTAL_WARD_ARMOR_PERCENT = 20;
