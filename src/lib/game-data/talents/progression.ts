import {
  MAX_HEALTH_PER_TALENT_POINT,
  MAX_PLAYER_HEALTH,
  XP_EARLY_POINT_DISCOUNT,
  XP_TRIANGULAR_MULTIPLIER,
} from "@/lib/game-constants";
import type { KeywordId } from "../types";
import { TALENT_TREE_KEYWORD_IDS } from "./xp-keywords";

export type TalentXP = Partial<Record<KeywordId, number>>;

export function xpThresholdForPoints(points: number): number {
  return points * (points + 1) * XP_TRIANGULAR_MULTIPLIER - Math.min(points, 2) * XP_EARLY_POINT_DISCOUNT;
}

const FIRST_POINT_XP = xpThresholdForPoints(1);
const INVERSE_CURVE_FACTOR = 4 / XP_TRIANGULAR_MULTIPLIER;

export function computeTalentPoints(xp: number): number {
  if (!Number.isFinite(xp) || xp > Number.MAX_SAFE_INTEGER || xp < FIRST_POINT_XP) return 0;
  // Restore the two early discounts when inverting the later triangular thresholds.
  const points = Math.floor((-1 + Math.sqrt(1 + INVERSE_CURVE_FACTOR * (xp + 2 * XP_EARLY_POINT_DISCOUNT))) / 2);
  // The square root can round up one point before large, still-valid thresholds.
  return xp < xpThresholdForPoints(points) ? points - 1 : points;
}

function computeTotalTalentPoints(talentXP: TalentXP): number {
  let total = 0;
  for (const keyword of Object.keys(talentXP) as KeywordId[]) {
    if (TALENT_TREE_KEYWORD_IDS.has(keyword)) total += computeTalentPoints(talentXP[keyword] ?? 0);
  }
  return total;
}

export function computeStartingMaxHealth(talentXP: TalentXP): number {
  return MAX_PLAYER_HEALTH + computeTotalTalentPoints(talentXP) * MAX_HEALTH_PER_TALENT_POINT;
}

export function xpToNextPoint(xp: number): number {
  return getTalentKeywordProgress(xp, 0).xpRemaining;
}

export function addTalentXP(xp: TalentXP, keywordIds: KeywordId[], amount = 1): TalentXP {
  const next = { ...xp };
  for (const kw of keywordIds) {
    next[kw] = Math.min(Number.MAX_SAFE_INTEGER, (next[kw] ?? 0) + amount);
  }
  return next;
}

export function computeRunEndTalentXPSnapshot(runTalentXP: TalentXP, multiplier: number): TalentXP {
  const next: TalentXP = {};
  for (const kw of Object.keys(runTalentXP) as KeywordId[]) {
    const amount = runTalentXP[kw];
    if (typeof amount === "number") {
      next[kw] = Math.min(Number.MAX_SAFE_INTEGER, Math.round(amount * multiplier));
    }
  }
  return next;
}

export function mergeTalentXPAwards(talentXP: TalentXP, awards: TalentXP): TalentXP {
  const nextTalentXP = { ...talentXP };
  for (const keyword of Object.keys(awards) as KeywordId[]) {
    const bonus = awards[keyword];
    if (bonus === undefined) continue;
    nextTalentXP[keyword] = Math.min(Number.MAX_SAFE_INTEGER, (nextTalentXP[keyword] ?? 0) + bonus);
  }
  return nextTalentXP;
}

export function countUnspentTalentPoints(
  earnedPoints: number,
  unlockedCount: number,
  totalTalents = earnedPoints,
): number {
  return Math.max(0, Math.min(earnedPoints, totalTalents) - unlockedCount);
}

export interface TalentKeywordProgress {
  totalXP: number;
  points: number;
  displayLevel: number;
  xpForNext: number;
  xpRemaining: number;
  progressPercent: number;
  spentPoints: number;
  unspentPoints: number;
  hasUnspent: boolean;
}

export function getTalentKeywordProgress(
  totalXP: number,
  unlockedCount: number,
  totalTalents?: number,
): TalentKeywordProgress {
  const points = computeTalentPoints(totalXP);
  const nextThreshold = xpThresholdForPoints(points + 1);
  const xpForNext = nextThreshold - xpThresholdForPoints(points);
  const xpRemaining = Math.max(0, nextThreshold - totalXP);
  const progressPercent = Math.min(100, Math.round(((xpForNext - xpRemaining) / xpForNext) * 100));
  const unspentPoints = countUnspentTalentPoints(points, unlockedCount, totalTalents);
  return {
    totalXP,
    points,
    displayLevel: points + 1,
    xpForNext,
    xpRemaining,
    progressPercent,
    spentPoints: unlockedCount,
    unspentPoints,
    hasUnspent: unspentPoints > 0,
  };
}
