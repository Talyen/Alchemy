import type { BattleResolutionContext, CompanionActionCue } from "./types";

/** One card or turn phase owns these events, including those emitted by nested effects. */
export function createBattleEventRecorder(context: BattleResolutionContext) {
  const companionActions: CompanionActionCue[] = [];
  const drawnCardUids: number[] = [];
  return {
    events: { companionActions, drawnCardUids },
    hooks: {
      onCardsDrawn(uids: readonly number[]) {
        drawnCardUids.push(...uids);
        context.onCardsDrawn?.(uids);
      },
      onCompanionAction(cue: CompanionActionCue) {
        companionActions.push(cue);
        context.onCompanionAction?.(cue);
      },
    },
  };
}
