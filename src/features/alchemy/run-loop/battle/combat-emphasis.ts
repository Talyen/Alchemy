import { REACTION_DEFINITIONS, type CombatTextEvent } from "@/lib/battle";
import { COMBAT_EMPHASIS_HEALTH_RATIO } from "@/lib/game-constants";
import { DAMAGE_TYPES, type DamageType } from "@/lib/game-data";
import { getKeywordTextShineColors } from "@/lib/keyword-text-shine";
import type { CombatEmphasis, CombatImpactCue, CombatTextBurst, ReactionAnnouncement } from "../../shared/types";

type Combatant = CombatTextEvent["target"];
/** `scale` is the Health a hit is judged against: elites and bosses count as an ordinary enemy. */
export type CombatantHealth = Record<Combatant, { scale: number; defeated: boolean }>;
type ImpactVisual = Omit<CombatImpactCue, "sequence" | "recoil">;

const RANK: Record<CombatEmphasis, number> = { big: 1, crushing: 2, lethal: 3 };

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
    for (const entry of direct) {
      if (entry.kind !== "damage" || !isDirectHit(entry) || entry.periodic) continue;
      const emphasis = emphasisForAmount(target, entry.amount, scale);
      if (emphasis) entry.emphasis = emphasis;
      keep(emphasis);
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
    if (keywords.length > 0)
      cue.reactionColors = [...new Set(keywords)].map((keyword) => getKeywordTextShineColors([keyword])[0]!);
  }
}
