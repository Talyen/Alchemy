import type { CombatTextEvent, CompanionActionCue } from "@/lib/battle";
import { createCompanionActionPlayback, type CompanionPlaybackCue } from "./companion-presentation";
import {
  CARD_REJECTION_FEEDBACK_MS,
  COMBAT_RECOIL_COOLDOWN_MS,
  COMBAT_TEXT_LIFETIME_MS,
  COMBAT_TEXT_MIN_LIFETIME_MS,
  SHAKE_DURATION_MS,
} from "@/lib/game-constants";
import { resolveGameDelay, TimerGroup } from "@/lib/animation/game-timer";
import type { CombatImpactCue, CombatTextBurst, ReactionAnnouncement } from "../../shared/types";
import { consolidateCombatBursts } from "./combat-feedback-merge";
import { prepareCombatFeedback } from "./combat-feedback-model";
import { largestEnemyHit, type CombatantHealth } from "./combat-emphasis";
import { advanceCombatFeedback, scheduleCombatFeedback, nextCombatFeedbackDeadline } from "./combat-feedback-queue";
import { playCombatTextSounds } from "./controller-utils";
import { shouldReduceMotion } from "@/lib/animation/animation-prefs";

type Combatant = "player" | "enemy";

export interface CombatFeedbackState {
  floatingCombatBursts: CombatTextBurst[];
  reactionAnnouncements: ReactionAnnouncement[];
  cardRejection: { cardKey: string; mana: boolean } | null;
  companionShaking: boolean;
  companionActionCue: CompanionPlaybackCue | null;
  companionVitals: NonNullable<CompanionActionCue["resolution"]>["before"] | null;
  playerImpactCue: CombatImpactCue | null;
  enemyImpactCue: CombatImpactCue | null;
  playerAttackToken: number;
  enemyAttackToken: number;
  playerCastToken: number;
  enemyCastToken: number;
  playerDodgeToken: number;
  enemyDodgeToken: number;
}

export interface CombatFeedbackActions {
  rejectCardPlay: (cardKey: string, mana: boolean) => boolean;
  shakeCompanion: () => void;
  enqueueCompanionActions: (cues: readonly CompanionActionCue[]) => void;
  clearCompanionActions: () => void;
  waitForCompanionActions: () => Promise<void>;
  telegraphAttack: (side: Combatant) => void;
  telegraphCast: (side: Combatant) => void;
  showCombatTexts: (events: CombatTextEvent[]) => void;
  clearFloatingCombatTexts: () => void;
}

export function createCombatFeedbackState(): CombatFeedbackState {
  return {
    floatingCombatBursts: [],
    reactionAnnouncements: [],
    cardRejection: null,
    companionShaking: false,
    companionActionCue: null,
    companionVitals: null,
    playerImpactCue: null,
    enemyImpactCue: null,
    playerAttackToken: 0,
    enemyAttackToken: 0,
    playerCastToken: 0,
    enemyCastToken: 0,
    playerDodgeToken: 0,
    enemyDodgeToken: 0,
  };
}

interface CombatFeedbackDeps {
  update: (reduce: (state: CombatFeedbackState) => Partial<CombatFeedbackState>) => void;
  isVisible: () => boolean;
  now: () => number;
  isCompanionCurrent?: (cue: CompanionActionCue) => boolean;
  /** Health as shown after the action. Without it, every hit keeps the ordinary treatment. */
  readHealth?: () => CombatantHealth;
  isBossFight?: () => boolean;
}

/** One owner for feedback resources; the store remains the sole owner of visible state. */
export function createCombatFeedback({
  update,
  isVisible,
  now,
  isCompanionCurrent,
  readHealth,
  isBossFight,
}: CombatFeedbackDeps): {
  actions: CombatFeedbackActions;
  cancel: () => void;
} {
  const textTimers = new TimerGroup();
  const shakeTimers = new TimerGroup();
  const rejectionTimers = new TimerGroup();
  const lastImpact = new Map<string, number>();
  let rejecting = false;
  let cancelCompanionShake: (() => void) | undefined;
  let generation = 0;
  let actionId = 0;
  let impactSequence = 0;
  let companionImpactSequence = 0;
  let textPlanRevision = 0;
  let bestEnemyHit = 0;
  let cancelTextDeadline: (() => void) | undefined;
  const companionPlayback = createCompanionActionPlayback(
    (companionActionCue) =>
      update(() => ({
        companionActionCue,
        companionVitals: companionActionCue?.resolution?.before ?? null,
      })),
    (cue) => isVisible() && (isCompanionCurrent?.(cue) ?? true),
    (cue) => {
      if (!cue.resolution) return;
      const current = generation;
      update(() => ({ companionVitals: cue.resolution!.after }));
      if (current !== generation || !isVisible()) return;
      const id = --companionImpactSequence;
      const texts = cue.resolution.texts.map((event) => ({ ...event, companionActionId: id }));
      showCombatTexts(texts);
      if (current === generation && isVisible()) playCombatTextSounds(texts);
    },
  );

  function cancelTexts() {
    generation += 1;
    textTimers.clearAll();
    cancelTextDeadline = undefined;
    textPlanRevision += 1;
  }

  function armTextDeadline(deadline: number, sequence: number) {
    cancelTextDeadline?.();
    cancelTextDeadline = undefined;
    if (!Number.isFinite(deadline) || sequence !== generation) return;
    cancelTextDeadline = textTimers.setTimeout(
      () => {
        if (sequence !== generation) return;
        cancelTextDeadline = undefined;
        const revision = ++textPlanRevision;
        let next = Infinity;
        update((state) => {
          const advanced = advanceCombatFeedback(state.floatingCombatBursts, state.reactionAnnouncements, now());
          next = nextCombatFeedbackDeadline(advanced.floatingCombatBursts, advanced.reactionAnnouncements);
          return advanced;
        });
        if (sequence === generation && revision === textPlanRevision) armTextDeadline(next, sequence);
      },
      Math.max(0, deadline - now()),
    );
  }

  function shakeCompanion() {
    cancelCompanionShake?.();
    // Arm before publishing: a synchronous subscriber may reset presentation.
    cancelCompanionShake = shakeTimers.setTimeout(() => {
      cancelCompanionShake = undefined;
      update(() => ({ companionShaking: false }));
    }, SHAKE_DURATION_MS);
    update(() => ({ companionShaking: true }));
  }

  function telegraph(kind: "Attack" | "Cast", side: Combatant) {
    const key = `${side}${kind}Token` as const;
    update((state) => ({ [key]: state[key] + 1 }));
  }

  function showCombatTexts(events: CombatTextEvent[]) {
    if (events.length === 0 || !isVisible()) return;
    const sequence = generation;
    const timestamp = now();
    const lifetimeMs = Math.max(COMBAT_TEXT_MIN_LIFETIME_MS, resolveGameDelay(COMBAT_TEXT_LIFETIME_MS));
    const health = readHealth?.();
    const prepared = prepareCombatFeedback(
      events,
      ++actionId,
      timestamp,
      lifetimeMs,
      health && isBossFight?.() ? { ...health, bestEnemyHit } : health,
    );
    bestEnemyHit = Math.max(bestEnemyHit, largestEnemyHit(prepared.bursts, prepared.reactions));
    if (prepared.bursts.length === 0 && prepared.reactions.length === 0) return;
    const revision = ++textPlanRevision;
    let dodged: Set<Combatant> | undefined;
    for (const event of events) {
      if (event.kind === "notice" && event.stat === "dodge") (dodged ??= new Set()).add(event.target);
    }
    const impacts: Partial<Pick<CombatFeedbackState, "playerImpactCue" | "enemyImpactCue">> = {};
    for (const key of ["playerImpactCue", "enemyImpactCue"] as const) {
      const visual = prepared.impacts[key];
      // Keep outcomes and sounds immediate while bounding repeated portrait motion.
      if (visual) {
        const special = visual.emphasis !== undefined || visual.reactionColors !== undefined;
        const recoil = special || timestamp - (lastImpact.get(key) ?? -Infinity) >= COMBAT_RECOIL_COOLDOWN_MS;
        if (recoil) lastImpact.set(key, timestamp);
        impacts[key] = { ...visual, recoil, sequence: ++impactSequence };
      }
    }
    let deadline = Infinity;
    update((state) => {
      const current = advanceCombatFeedback(state.floatingCombatBursts, state.reactionAnnouncements, timestamp);
      const bursts = consolidateCombatBursts(current.floatingCombatBursts, prepared.bursts, timestamp);
      const scheduled = scheduleCombatFeedback(
        bursts,
        [...current.reactionAnnouncements, ...prepared.reactions],
        timestamp,
        lifetimeMs,
        shouldReduceMotion(),
      );
      deadline = nextCombatFeedbackDeadline(scheduled.floatingCombatBursts, scheduled.reactionAnnouncements);
      return {
        ...scheduled,
        ...impacts,
        playerDodgeToken: state.playerDodgeToken + Number(dodged?.has("player") ?? false),
        enemyDodgeToken: state.enemyDodgeToken + Number(dodged?.has("enemy") ?? false),
      };
    });
    // A subscriber may reset or admit newer text during publication. Its
    // queue, rather than this older plan, owns the next deadline.
    if (sequence !== generation || revision !== textPlanRevision) return;
    armTextDeadline(deadline, sequence);
  }

  return {
    cancel: () => {
      cancelTexts();
      shakeTimers.clearAll();
      rejectionTimers.clearAll();
      rejecting = false;
      bestEnemyHit = 0;
      lastImpact.clear();
      cancelCompanionShake = undefined;
      companionPlayback.clear(false);
    },
    actions: {
      rejectCardPlay: (cardKey, mana) => {
        if (rejecting || !isVisible()) return false;
        rejecting = true;
        rejectionTimers.setTimeout(() => {
          rejecting = false;
          update(() => ({ cardRejection: null }));
        }, CARD_REJECTION_FEEDBACK_MS);
        update(() => ({ cardRejection: { cardKey, mana } }));
        return true;
      },
      shakeCompanion,
      enqueueCompanionActions: (cues) => companionPlayback.enqueue(cues),
      clearCompanionActions: () => companionPlayback.clear(),
      waitForCompanionActions: () => companionPlayback.waitForIdle(),
      telegraphAttack: (side) => telegraph("Attack", side),
      telegraphCast: (side) => telegraph("Cast", side),
      showCombatTexts,
      clearFloatingCombatTexts: () => {
        cancelTexts();
        update(() => ({
          floatingCombatBursts: [],
          reactionAnnouncements: [],
          playerImpactCue: null,
          enemyImpactCue: null,
          playerDodgeToken: 0,
          enemyDodgeToken: 0,
        }));
      },
    },
  };
}
