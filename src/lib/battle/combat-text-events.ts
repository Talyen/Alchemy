import { harmfulPlayerStatusIds } from "@/lib/game-data";
import type { BattleState, CombatTextEvent } from "./types";

type NumericText = Extract<CombatTextEvent, { amount: number }>;
type NumericTextDetails = Omit<NumericText, "target" | "kind" | "stat" | "amount">;
type NoticeText = Exclude<Extract<CombatTextEvent, { kind: "notice" }>, { signal: "reaction" }>;

// Producers choose the event kind; filtering and merging remain owned here.
function numericText(kind: NumericText["kind"]) {
  return (
    texts: CombatTextEvent[],
    target: NumericText["target"],
    stat: NumericText["stat"],
    amount: number,
    details: NumericTextDetails = {},
  ): void => mergeCombatText(texts, { target, kind, stat, amount, ...details });
}

export const emitDamageText = numericText("damage");
export const emitStatusText = numericText("status");
export const emitHealText = numericText("heal");
export const emitMultiplyText = numericText("multiply");

/** Compare only the mitigation step, before ordinary Armor decay or on-hit rewards. */
export function reportEnemyMitigationLoss(
  before: BattleState,
  after: BattleState,
  texts: CombatTextEvent[],
  absorbedDamage?: number,
  blockFeedback?: CombatTextEvent["feedback"],
): void {
  const block = before.enemyMitigation.block - after.enemyMitigation.block;
  if (block > 0)
    emitDamageText(texts, "enemy", "block", block, {
      ...(absorbedDamage !== undefined && absorbedDamage !== block ? { absorbedDamage } : {}),
      ...(blockFeedback ? { feedback: blockFeedback } : {}),
    });
  const armor = before.enemyMitigation.armor - after.enemyMitigation.armor;
  if (armor > 0) emitDamageText(texts, "enemy", "armor", armor, { impact: false });
}

export function emitNoticeText(
  texts: CombatTextEvent[],
  target: NoticeText["target"],
  stat: NoticeText["stat"],
  text: string,
  details: Omit<NoticeText, "target" | "kind" | "stat" | "text"> = {},
): void {
  mergeCombatText(texts, { target, kind: "notice", stat, text, ...details });
}

export function emitEnemyBuildupImmunity(
  state: BattleState,
  stat: "stun" | "freeze",
  amount: number,
  combatTexts: CombatTextEvent[],
): void {
  if (amount <= 0 || state.enemyHealth <= 0 || state.enemyCC.cooldown <= 0) return;
  mergeCombatText(combatTexts, {
    target: "enemy",
    kind: "notice",
    stat,
    signal: "immune",
    text: `Immune to ${stat === "stun" ? "Stun" : "Freeze"}`,
  });
}

export function shouldShowCombatText(event: CombatTextEvent) {
  return (
    event.kind !== "status" ||
    // Standalone enemy status procs can explicitly request feedback even without a damage packet.
    (event.target === "enemy" && event.feedback === "secondary") ||
    !harmfulPlayerStatusIds.includes(event.stat as (typeof harmfulPlayerStatusIds)[number])
  );
}

/** Identity only; filtering and presentation capacity are handled by the caller. */
export function canMergeCombatText(event: CombatTextEvent, nextEvent: CombatTextEvent): boolean {
  if (
    event.target !== nextEvent.target ||
    event.stat !== nextEvent.stat ||
    event.kind !== nextEvent.kind ||
    event.feedback !== nextEvent.feedback ||
    event.companionActionId !== nextEvent.companionActionId
  )
    return false;
  if (event.kind === "notice" && nextEvent.kind === "notice")
    return event.text === nextEvent.text && event.signal === nextEvent.signal;
  return (
    event.kind !== "notice" &&
    nextEvent.kind !== "notice" &&
    event.reactionId === nextEvent.reactionId &&
    event.detonation === nextEvent.detonation &&
    event.impact === nextEvent.impact &&
    !!event.periodic === !!nextEvent.periodic &&
    event.additive !== false &&
    nextEvent.additive !== false &&
    Math.sign(event.amount) === Math.sign(nextEvent.amount)
  );
}

export function mergeCombatText(combatTexts: CombatTextEvent[], nextEvent: CombatTextEvent) {
  if (!shouldShowCombatText(nextEvent)) return;

  const existing = combatTexts.find((event) => canMergeCombatText(event, nextEvent));
  if (!existing) combatTexts.push(nextEvent);
  else if (existing.kind !== "notice" && nextEvent.kind !== "notice") {
    const previousAmount = existing.amount;
    existing.amount += nextEvent.amount;
    if (existing.healthLost !== undefined || nextEvent.healthLost !== undefined)
      existing.healthLost = (existing.healthLost ?? previousAmount) + (nextEvent.healthLost ?? nextEvent.amount);
    if (existing.absorbedDamage !== undefined || nextEvent.absorbedDamage !== undefined)
      existing.absorbedDamage =
        (existing.absorbedDamage ?? previousAmount) + (nextEvent.absorbedDamage ?? nextEvent.amount);
    if (nextEvent.critical) existing.critical = true;
    if (nextEvent.periodic) existing.periodic = true;
  }
}
