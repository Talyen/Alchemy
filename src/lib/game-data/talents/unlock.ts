import { normalizeUnlockedTalents } from "./compute";
import type { KeywordId } from "../types";
import { countImplementedTalents, getAllocatableTalentChoices, getTalentTreeKeywordView } from "./choices";
import { computeTalentPoints, countUnspentTalentPoints, type TalentXP } from "./progression";
import { getTalentById } from "./talent-pool-definitions";
import type { UnlockedTalents } from "./types";

export type UnlockTalentFailureReason =
  | "unknown-talent"
  | "keyword-mismatch"
  | "already-unlocked"
  | "no-unspent-points"
  | "not-eligible-choice";

export type UnlockTalentResult = { ok: true } | { ok: false; reason: UnlockTalentFailureReason };

/** A menu/indicator predicate; spending a point still goes through canUnlockTalent. */
export function hasUnspentTalentPoint(talentXP: TalentXP, unlockedTalents: UnlockedTalents): boolean {
  let normalized: UnlockedTalents | undefined;
  return getTalentTreeKeywordView().some((keywordId) => {
    const points = computeTalentPoints(talentXP[keywordId] ?? 0);
    if (points === 0) return false;
    normalized ??= normalizeUnlockedTalents(unlockedTalents);
    return countUnspentTalentPoints(points, normalized[keywordId]?.length ?? 0, countImplementedTalents(keywordId)) > 0;
  });
}

function canUnlockNormalizedTalent(
  keywordId: KeywordId,
  talentId: string,
  talentXP: TalentXP,
  unlockedTalents: UnlockedTalents,
  normalized = false,
): UnlockTalentResult {
  const talent = getTalentById(talentId);
  if (!talent) return { ok: false, reason: "unknown-talent" };
  if (talent.keywordId !== keywordId) return { ok: false, reason: "keyword-mismatch" };

  const unlockedIds = (normalized ? unlockedTalents : normalizeUnlockedTalents(unlockedTalents))[keywordId] ?? [];
  if (unlockedIds.includes(talentId)) return { ok: false, reason: "already-unlocked" };

  const points = computeTalentPoints(talentXP[keywordId] ?? 0);
  if (countUnspentTalentPoints(points, unlockedIds.length, countImplementedTalents(keywordId)) === 0) {
    return { ok: false, reason: "no-unspent-points" };
  }

  if (!getAllocatableTalentChoices(keywordId, unlockedIds).some((entry) => entry.id === talentId)) {
    return { ok: false, reason: "not-eligible-choice" };
  }

  return { ok: true };
}

export function canUnlockTalent(
  keywordId: KeywordId,
  talentId: string,
  talentXP: TalentXP,
  unlockedTalents: UnlockedTalents,
): UnlockTalentResult {
  return canUnlockNormalizedTalent(keywordId, talentId, talentXP, unlockedTalents);
}

export function tryUnlockTalent(
  keywordId: KeywordId,
  talentId: string,
  talentXP: TalentXP,
  unlockedTalents: UnlockedTalents,
): { unlockedTalents: UnlockedTalents } | { unlockedTalents: null; reason: UnlockTalentFailureReason } {
  const normalized = normalizeUnlockedTalents(unlockedTalents);
  const result = canUnlockNormalizedTalent(keywordId, talentId, talentXP, normalized, true);
  if (!result.ok) return { unlockedTalents: null, reason: result.reason };

  return {
    unlockedTalents: {
      ...normalized,
      [keywordId]: [...(normalized[keywordId] ?? []), talentId],
    },
  };
}
