import { REACTION_DEFINITIONS, type CombatTextEvent } from "@/lib/battle";
import { COMBAT_EMPHASIS_HEALTH_RATIO, COMBAT_RECORD_MIN_DAMAGE } from "@/lib/game-constants";
import { DAMAGE_TYPES, type DamageType } from "@/lib/game-data";
import { getKeywordTextShineColors } from "@/lib/keyword-text-shine";
import type {
  CombatEmphasis,
  CombatImpactCue,
  CombatTextBurst,
  FloatingCombatText,
  ReactionAnnouncement,
} from "../../shared/types";

type Combatant = CombatTextEvent["target"];
/** `scale` is the Health a hit is judged against: elites and bosses count as an ordinary enemy. */
export type CombatantHealth = Record<Combatant, { scale: number; defeated: boolean }> & {
  /** Only boss fights keep a best hit. Zero until the opening hit sets the mark to beat. */
  bestEnemyHit?: number;
};
type ImpactVisual = Omit<CombatImpactCue, "sequence" | "recoil">;

const RANK: Record<CombatEmphasis, number> = { big: 1, crushing: 2, record: 3, lethal: 4 };

function isDirectHit(event: CombatTextEvent) {
  return (
    event.kind === "damage" &&
    event.impact !== false &&
    event.amount > 0 &&
    (event.stat === "health" || DAMAGE_TYPES.includes(event.stat as DamageType))
  );
}

function emphasisForAmount(target: Combatant, amount: number, scale: number): CombatEmphasis | undefined {
  const ratio = scale > 0 ? amount / scale : 0;
  if (ratio >= COMBAT_EMPHASIS_HEALTH_RATIO[target].crushing) return "crushing";
  return ratio >= COMBAT_EMPHASIS_HEALTH_RATIO[target].big ? "big" : undefined;
}

function directHits(entries: FloatingCombatText[]) {
  return entries.filter((entry) => entry.kind === "damage" && isDirectHit(entry) && !entry.periodic);
}

function largestHit(entries: FloatingCombatText[]) {
  let largest: FloatingCombatText | undefined;
  for (const entry of directHits(entries)) {
    if (!largest || amountOf(entry) > amountOf(largest)) largest = entry;
  }
  return largest;
}

function amountOf(entry: FloatingCombatText) {
  return entry.kind === "notice" ? 0 : entry.amount;
}

/** The biggest hit an action landed on the enemy, counting the hits a reaction shows itself. */
export function largestEnemyHit(bursts: CombatTextBurst[], reactions: ReactionAnnouncement[]): number {
  const shown = [...bursts, ...reactions].filter((group) => group.target === "enemy");
  const largest = largestHit(shown.flatMap((group) => group.entries));
  return largest ? amountOf(largest) : 0;
}

/** Ranks a prepared action's own copies. Resolved events and their amounts stay untouched. */
export function emphasizeCombatFeedback(
  bursts: CombatTextBurst[],
  reactions: ReactionAnnouncement[],
  impacts: Partial<Record<"playerImpactCue" | "enemyImpactCue", ImpactVisual>>,
  health: CombatantHealth,
) {
  for (const target of ["player", "enemy"] as const) {
    const cue = impacts[target === "player" ? "playerImpactCue" : "enemyImpactCue"];
    const { scale, defeated } = health[target];
    const direct = bursts.filter((burst) => burst.target === target).flatMap((burst) => burst.entries);
    const announced = reactions.filter((reaction) => reaction.target === target);
    let strongest: CombatEmphasis | undefined;
    const keep = (emphasis: CombatEmphasis | undefined) => {
      if (emphasis && (!strongest || RANK[emphasis] > RANK[strongest])) strongest = emphasis;
    };
    for (const entry of directHits(direct)) {
      const emphasis = emphasisForAmount(target, amountOf(entry), scale);
      if (emphasis) entry.emphasis = emphasis;
      keep(emphasis);
    }
    if (target === "enemy" && health.bestEnemyHit) {
      const largest = largestHit(direct);
      if (largest && amountOf(largest) > health.bestEnemyHit && amountOf(largest) >= COMBAT_RECORD_MIN_DAMAGE) {
        largest.emphasis = "record";
        keep("record");
      }
    }
    for (const reaction of announced) {
      reaction.emphasized = true;
      for (const entry of reaction.entries)
        if (entry.kind === "damage") keep(emphasisForAmount(target, entry.amount, scale));
    }
    if (defeated) {
      // One number carries the kill, including a final tick of Burn, Bleed or Poison.
      const hits = direct.filter((entry) => isDirectHit(entry));
      const last = hits.reduce<(typeof hits)[number] | undefined>(
        (best, entry) =>
          !best || (entry.kind === "damage" && best.kind === "damage" && entry.amount > best.amount) ? entry : best,
        undefined,
      );
      if (last) last.emphasis = "lethal";
      if (last || announced.some((reaction) => reaction.entries.length > 0)) keep("lethal");
    }
    if (!cue) continue;
    if (strongest) cue.emphasis = strongest;
    const keywords = announced.flatMap((reaction) =>
      reaction.reactionIds.flatMap((id) => [...REACTION_DEFINITIONS[id].keywords]),
    );
    if (keywords.length > 0) {
      cue.reactionIds = announced.flatMap((reaction) => reaction.reactionIds);
      cue.reactionColors = [...new Set(keywords)].map((keyword) => getKeywordTextShineColors([keyword])[0]!);
    }
  }
}
