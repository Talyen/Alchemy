export const IMAGE_PRELOAD_BATCH_SIZE = 4;
export const IMAGE_PRELOAD_TIMEOUT_MS = 15_000;

export const MOTION_FADE_MS = 180;
export const TOOLTIP_FADE_MS = 120;

export const NAVIGATION_DELAY_MS = 100;
export const CAMPFIRE_ANIMATION_MS = 1200;

export const INITIAL_LOAD_MIN_DURATION_MS = 5000;
export const FONT_PRELOAD_TIMEOUT_MS = 10_000;
export const STARTUP_LOAD_IMAGE_WEIGHT = 0.85;
export const STARTUP_LOAD_FONT_WEIGHT = 0.05;
export const STARTUP_LOAD_BOOTSTRAP_WEIGHT = 0.1;
export const STARTUP_BAR_INCOMPLETE_CAP = 0.92;
export const STARTUP_BAR_TAU_MS = 220;
export const STARTUP_BAR_TRICKLE_PER_SEC = 0.04;
export const STARTUP_BAR_REVEAL_THRESHOLD = 0.995;

export const SHIMMER_COOLDOWN_MS = 350;
export const COMBAT_TEXT_MERGE_WINDOW_MS = 250;
export const COMBAT_RECOIL_COOLDOWN_MS = 180;
export const COMBAT_DODGE_DURATION_MS = 460;
export const COMBAT_IMPACT_NORMAL_HEALTH_RATIO = 0.05;
export const COMBAT_IMPACT_HEAVY_HEALTH_RATIO = 0.2;
export const CARD_REJECTION_FEEDBACK_MS = 260;
export const COMBAT_TEXT_LIFETIME_MS = 1050;
export const COMBAT_TEXT_MIN_LIFETIME_MS = 400;
export const COMBAT_TEXT_BASE_SIZE_PX = 38.4;
export const COMBAT_TEXT_MOTION = {
  initialScale: 0.9,
  peakScale: 1.85,
  holdScale: 1.55,
  finalScale: 1.2,
  popMs: 85,
  settleMs: 85,
  riseStartMs: 240,
  riseMs: 810,
  risePx: 76,
  reactionOffsetPx: 0,
  reactionRisePx: 24,
  shrinkMs: 760,
  fadeMs: 280,
  statusSize: 0.8,
  reactionSize: 1.25,
  minimumLaunchGapMs: 80,
  maximumQueueDelayMs: 180,
  reactionLaunchGapMs: 320,
  maximumReactionQueueDelayMs: 640,
  nearbyLaunchWindowMs: 360,
  fanStartPx: 16,
  fanDriftPx: 20,
  fanMs: 400,
  reactionRowPx: 32,
  impactRowPx: 24,
  statusRowPx: 24,
  clearancePx: 6,
  sampleMs: 15,
} as const;
export const REACTION_TEXT_LIFETIME_MS = 1600;
/**
 * Share of maximum Health that makes a hit rare; everything below `big` stays ordinary.
 * Enemy turns land far larger shares than single cards do, so the hero's bar is higher.
 */
export const COMBAT_EMPHASIS_HEALTH_RATIO = {
  enemy: { big: 0.2, crushing: 0.35 },
  player: { big: 0.3, crushing: 0.5 },
} as const;
/** A smaller best hit on a boss is not worth celebrating. */
export const COMBAT_RECORD_MIN_DAMAGE = 6;
/** Number size, frozen contact time, and sparks for each emphasized impact. */
export const COMBAT_EMPHASIS = {
  big: { textSize: 1.2, holdMs: 30, sparkCount: 48, sparkSpeed: 1.25, vfxMs: 520 },
  crushing: { textSize: 1.42, holdMs: 80, sparkCount: 76, sparkSpeed: 1.6, vfxMs: 640 },
  /** The best hit yet on a boss. */
  record: { textSize: 1.9, holdMs: 80, sparkCount: 84, sparkSpeed: 1.7, vfxMs: 700 },
  lethal: { textSize: 1.42, holdMs: 120, sparkCount: 84, sparkSpeed: 1.7, vfxMs: 700 },
} as const;
/** Crushing and record hits throw sparks and light out the far side. Margin is a share of the portrait's height. */
export const IMPACT_BURST = {
  margin: 0.75,
  durationMs: 560,
  maxPixels: 2_000_000,
  recordColors: ["#ffe7ae", "#ffb52e"],
} as const;
export const REACTION_IMPACT = {
  textSize: 1.25,
  sparkCount: 64,
  sparkSpeed: 1.45,
  vfxMs: 640,
  slamScale: 1.5,
  slamMs: 110,
} as const;
/** A claimed or bought card lifts off its tile and lands in the View Deck button. */
export const CARD_TO_DECK_MOTION = {
  durationMs: 460,
  liftScale: 1.06,
  arcRatio: 0.22,
  landMs: 300,
  holdMs: 520,
} as const;
export const COUNT_ROLL_MS = 420;
/** Victory loot drops in after the screen fade, one resource after another, counts up, then settles. */
export const LOOT_COUNT_IN = { startMs: 240, staggerMs: 150, dropMs: 180, settleMs: 700 } as const;
/** A removed card burns from the bottom edge up; the screen holds so nothing arrives beneath the flames. */
export const CARD_BURN_MOTION = { durationMs: 620, holdMs: 420, sparkCount: 34 } as const;
/** Reveals for a card that has just changed. Any press skips to the end. Each burst meets the end of its gathering sound. */
export const CARD_CEREMONY = {
  stageScale: 1.22,
  corruption: { centerMs: 240, burstMs: 1000, splitMs: 1400, endMs: 1900 },
  transmutation: { centerMs: 240, burstMs: 950, endMs: 1500 },
  brew: { gatherMs: 280, burstMs: 960, endMs: 1560 },
} as const;
/** Steel rings around the card at each blocked hit, and breaks off when Block runs out. */
export const SHIELD_IMPACT = {
  durationMs: 700,
  breakMs: 950,
  matchMs: 150,
  fullRatio: 0.4,
  canvasRatio: 1.9,
  /** Moves the canvas away from the attacker, where the broken steel flies. In card heights. */
  awayShift: 0.3,
} as const;
/** A summoned Companion's card flies out of the hand, hangs over its corner for a beat, then drops. */
export const COMPANION_LANDING = {
  flightMs: 360,
  contactMs: 520,
  endMs: 1400,
  hoverPx: 74,
  hoverScale: 1.2,
  /** Canvas reach around the card's bottom edge, in card widths. */
  dust: { wide: 3.1, above: 0.85, below: 0.32, durationMs: 860 },
  heroDip: { px: 5, durationMs: 380 },
} as const;
/** Claimed Gear and Trinkets hop where they stand. Rarer Gear hops higher and brighter. */
export const ITEM_HOP = {
  durationMs: 620,
  /** Share of the hop at which the item touches down. */
  landAt: 0.64,
  /** Keeps the reward screen up until the hop has been seen. */
  holdMs: 640,
  rarity: {
    basic: { rise: 0.15, glow: 14, bright: 1.25 },
    astral: { rise: 0.19, glow: 24, bright: 1.4 },
    unique: { rise: 0.24, glow: 34, bright: 1.6 },
  },
} as const;
/** Spacing between level sounds, so one fades before the next and at most two are heard. */
export const LEVEL_UP_SOUND = { stepGapMs: 240, chordGapMs: 700 } as const;
/** Coins shuffle softly while earned amounts count up, rising a little. Each finishes before the next. */
export const COUNT_TICK = {
  volume: 0.6,
  rateStep: 0.015,
  maxRate: 1.12,
  gapMs: 110,
  restMs: 500,
  /** Counting stays silent this long after a Talent level rings. */
  levelHushMs: 700,
} as const;
/** Drafted cards fan out from their stack. */
export const DRAFT_FAN_MOTION = { startMs: 300, durationMs: 420, staggerMs: 55 } as const;
/** The hero crosses to the chosen Labyrinth room before the map fades. Mirrors `.labyrinth-hero-travel`. */
export const LABYRINTH_TRAVEL_MOTION = { durationMs: 340, holdMs: 400 } as const;
/** Run-end Talent bars replay the XP earned; each level crossed adds time, up to the cap. */
export const TALENT_XP_REPLAY = {
  startMs: 320,
  baseMs: 800,
  perLevelMs: 260,
  maxMs: 1600,
  staggerMs: 70,
} as const;
export const CARD_ACTIVATION_ROTATION_DEGREES = 4.2;

export const COMBATANT_STATUS_EFFECT_PHASE_MS = 4000;

export const COMBATANT_STATUS_ORBIT_RADIUS = 0.42;

export const COMBATANT_STATUS_STAR_COUNT = 8;

export const COMBATANT_FREEZE_ENCROACH_PROGRESS = 0.35;

export const COMBATANT_STATUS_FROST_OPACITY = 0.75;

export const COMBATANT_STATUS_FLAKE_COUNT = 12;

export const CARD_TRANSFER_CONFIG = {
  drawDurationSec: 0.44,
  discardDurationSec: 0.46,
  /** Each card leaves while the one before it is still turning over. */
  drawStaggerMs: 95,
  discardStaggerMs: 80,
  /** The turn happens over open table, clear of both the hand and the pile. */
  drawFlipTimes: [0.12, 0.74],
  discardFlipTimes: [0.14, 0.78],
  perspectivePx: 900,
  completionBufferMs: 120,
  requiredStableSlotFrames: 2,
  maxSlotStabilizeFrames: 12,
  soundVolume: 0.4,
  stableRectTimeoutMs: 2000,
  rectEpsilonPx: 0.5,
  arcRatio: 0.2,
} as const;

export const GHOST_TRAVEL_SCALE = 0.74;
export const GHOST_TARGET_Y_RATIO = 0.95;
export const GHOST_FALLBACK_WIDTH_PX = 160;
export const GHOST_FALLBACK_HEIGHT_PX = 220;
export const GHOST_FALLBACK_CENTER_Y_RATIO = 0.3;
export const BATTLE_PARTICLE_COUNT = 80;
export const BATTLE_PARTICLE_INTENSITY_NORMAL = 2.0;
export const BATTLE_PARTICLE_INTENSITY_BOSS = 2.9;

export const HAND_FAN_VERTICAL_STEP_PX = 10;
export const HAND_FAN_ROTATION_DEGREES = 4.2;
export const HAND_REST_DROP_PX = 12;
export const HAND_HOVER_LIFT_PX = 26;
export const HAND_HOVER_ROTATION_DEGREES = 2.6;

export const HAND_HOVER_TOOLTIP_PADDING_PX = 16;

export const HAND_REFLOW_MOTION_MS = 320;
export const HAND_CARD_BASE_Z_INDEX = 10;
export const HAND_CARD_HOVER_Z_INDEX = 40;
export const CARD_FLIGHT_Z_INDEX = 120;

export const WISH_OVERLAY_Z_INDEX = 90;

export const HOMESTEAD_FEEDBACK = {
  valueMs: 180,
  resizeMs: 180,
  starMs: 360,
  tooltipPopMs: 360,
  revealMs: 400,
  glowMs: 450,
  feedbackMs: 500,
} as const;
