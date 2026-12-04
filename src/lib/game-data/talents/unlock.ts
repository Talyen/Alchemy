import { normalizeUnlockedTalents } from "./compute";
import type { KeywordId } from "../types";
import { countImplementedTalents, getAllocatableTalentChoices, getTalentTreeKeywordView } from "./choices";
import { computeTalentPoints, countUnspentTalentPoints, type TalentXP } from "./progression";
import { getTalentById, talentPool } from "./talent-pool-definitions";
import type { TalentDefinition, UnlockedTalents } from "./types";

export type UnlockTalentFailureReason =
  | "unknown-talent"
  | "keyword-mismatch"
  | "already-unlocked"
  | "no-unspent-points"
  | "not-eligible-choice";

export type UnlockTalentResult = { ok: true } | { ok: false; reason: UnlockTalentFailureReason };

function* treesWithUnspentPoints(talentXP: TalentXP, unlockedTalents: UnlockedTalents) {
  let normalized: UnlockedTalents | undefined;
  for (const keywordId of getTalentTreeKeywordView()) {
    const points = computeTalentPoints(talentXP[keywordId] ?? 0);
    if (!points) continue;
    const unlockedIds = unlockedTalents[keywordId]?.length
      ? ((normalized ??= normalizeUnlockedTalents(unlockedTalents))[keywordId] ?? [])
      : [];
    if (countUnspentTalentPoints(points, unlockedIds.length, countImplementedTalents(keywordId)) > 0)
      yield { keywordId, unlockedIds };
  }
}

/** A menu/indicator predicate; spending a point still goes through canUnlockTalent. */
export function hasUnspentTalentPoint(talentXP: TalentXP, unlockedTalents: UnlockedTalents): boolean {
  return !treesWithUnspentPoints(talentXP, unlockedTalents).next().done;
}

export function getUnlockableTalents(talentXP: TalentXP, unlockedTalents: UnlockedTalents): TalentDefinition[] {
  const eligible = new Set<TalentDefinition>();
  for (const { keywordId, unlockedIds } of treesWithUnspentPoints(talentXP, unlockedTalents)) {
    for (const talent of getAllocatableTalentChoices(keywordId, unlockedIds)) eligible.add(talent);
  }
  // Seeded choices use catalog order, which can differ from the tree overview.
  return eligible.size ? talentPool.filter((talent) => eligible.has(talent)) : [];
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
