import {
  createEmptyRewardState,
  hydrateAlchemistState,
  hydrateEquipmentShopState,
  hydrateMysteryVisit,
  hydrateShopState,
  hydrateTrinketShopState,
  restorePendingRewardBundle,
  serializePendingReward,
  serializeMysteryVisit,
  serializeTrinketShopState,
  type ActiveRunData,
  type RunActivity,
  type PersistedRunActivity,
} from "@/lib/active-run-session";
import { battleSnapshot } from "@/lib/battle";
import type { Screen } from "@/lib/routing";
import type { RunSessionFields } from "../session/run-domain-types";
import {
  ACTIVE_RUN_PROGRESS_KEYS,
  createInitialActiveRunFields,
  type ActiveRunProgressFields,
} from "../session/run-state-init";

interface RunResumeSource {
  run: ActiveRunProgressFields;
  session: RunSessionFields;
}

type RunResumeProjection = Omit<ActiveRunData, "activity"> & {
  activity: PersistedRunActivity | { kind: "idle" } | { kind: "mystery"; data: null };
};

function pickActiveRunProgress(run: ActiveRunProgressFields): ActiveRunProgressFields {
  const progress = {} as ActiveRunProgressFields;
  // Single container cast for union-key mechanics: every key comes from
  // ACTIVE_RUN_PROGRESS_KEYS, whose exhaustiveness over
  // ActiveRunProgressFields is compile-guarded (see the key guards in
  // run-domain-store-test), so each read really is its field's type.
  const writable = progress as Record<(typeof ACTIVE_RUN_PROGRESS_KEYS)[number], unknown>;
  for (const key of ACTIVE_RUN_PROGRESS_KEYS) {
    writable[key] = run[key];
  }
  return progress;
}

function projectActivity(activity: RunActivity): RunResumeProjection["activity"] {
  switch (activity.kind) {
    case "inactive":
    case "idle":
      return { kind: "idle" };
    case "battle": {
      // Metrics are presentation diagnostics: strip them so combat telemetry
      // cannot dirty the save or arm the progress gate.
      const { battleMetrics: _metrics, ...persisted } = battleSnapshot(activity.data.battleState);
      return { kind: "battle", data: { battleState: persisted } };
    }
    case "rewards": {
      const reward = serializePendingReward(activity.data.state, activity.data.companionCards);
      if (reward) return { kind: "rewards", data: reward };
      const { choices: _choices, ...defaults } = createEmptyRewardState();
      return {
        kind: "rewards",
        data: {
          ...defaults,
          rewardType: "card",
          choiceIds: [],
          companionChoiceIds: [],
        },
      };
    }
    case "destination": {
      const state = activity.data;
      return {
        kind: "destination",
        data: {
          destinations: [...state.destinations],
          selectedBossId: state.selectedBossId,
          lastVictoryEnemyType: state.lastVictoryEnemyType,
          lastVictoryContentSystem: state.lastVictoryContentSystem,
        },
      };
    }
    case "mystery": {
      const data = serializeMysteryVisit(activity.data);
      return { kind: "mystery", data };
    }
    case "trinket-shop":
      return { kind: "trinket-shop", data: serializeTrinketShopState(activity.data) };
    case "draft-deck":
    case "difficulty-select":
    case "labyrinth-map":
    case "wildwood-removal":
      return { kind: activity.kind };
    case "campfire":
    case "transmutation":
    case "shop":
    case "alchemist":
    case "equipment-shop":
    case "corruption":
      return activity;
    default:
      throw new Error("Unknown run activity");
  }
}
function projectSessionFields(mode: ActiveRunProgressFields["contentSystemType"], session: RunSessionFields) {
  const labyrinth = mode === "labyrinth";
  return {
    labyrinthMap: labyrinth ? session.labyrinthMap : null,
    labyrinthPendingNode: labyrinth ? session.activeLabyrinthPendingNode : null,
    activeLabyrinthModifiers: labyrinth ? session.activeLabyrinthModifiers : [],
    activeLabyrinthRewardModifiers: labyrinth ? session.activeLabyrinthRewardModifiers : [],
    wildwoodDraft: mode === "wildwood" ? session.wildwoodDraft : null,
    starterDraftChoices: mode === "wildwood" ? null : session.starterDraftChoices,
  };
}

export function projectRunResumeSnapshot({ run, session }: RunResumeSource): RunResumeProjection | null {
  if (session.activity.kind === "inactive") return null;
  return {
    ...pickActiveRunProgress(run),
    ...projectSessionFields(run.contentSystemType, session),
    activity: projectActivity(session.activity),
  };
}

// Projections are acyclic save data. Identity skips borrowed immutable branches;
// structural comparison handles derived wire objects and ID arrays without JSON
// serialization or a second field/activity classification.
function saveValuesEqual(previous: unknown, next: unknown): boolean {
  if (Object.is(previous, next)) return true;
  if (previous === null || next === null || typeof previous !== "object" || typeof next !== "object") return false;
  if (Array.isArray(previous)) {
    if (!Array.isArray(next) || previous.length !== next.length) return false;
    return previous.every((item, index) => saveValuesEqual(item, next[index]));
  }
  if (Array.isArray(next)) return false;
  const keys = Object.keys(previous);
  if (keys.length !== Object.keys(next).length) return false;
  return keys.every(
    (key) => Object.hasOwn(next, key) && saveValuesEqual(Reflect.get(previous, key), Reflect.get(next, key)),
  );
}

/** Compare the same persisted fields, projecting only branches touched by a command. */
export function runResumeInputsEqual(previous: RunResumeSource, next: RunResumeSource): boolean {
  if (previous.run === next.run && previous.session === next.session) return true;
  const before = previous.session.activity;
  const after = next.session.activity;
  if (before.kind === "inactive" || after.kind === "inactive") return before.kind === after.kind;
  if (before.kind !== after.kind) return false;
  if (
    previous.run !== next.run &&
    !ACTIVE_RUN_PROGRESS_KEYS.every((key) => saveValuesEqual(previous.run[key], next.run[key]))
  )
    return false;
  if (previous.session === next.session) return true;
  return (
    saveValuesEqual(
      projectSessionFields(previous.run.contentSystemType, previous.session),
      projectSessionFields(next.run.contentSystemType, next.session),
    ) &&
    (before === after || saveValuesEqual(projectActivity(before), projectActivity(after)))
  );
}

/** Strict wire encoding stays separate from projecting construction-only commands. */
export function encodeRunResumeSnapshot(source: RunResumeSource): ActiveRunData {
  const projection = projectRunResumeSnapshot(source);
  if (!projection || projection.activity.kind === "idle") {
    throw new Error("An active run must establish a resumable activity before saving");
  }
  const activity = projection.activity;
  if (activity.kind === "mystery") {
    if (activity.data === null) throw new Error("Mystery activity requires its resolved visit");
    return { ...projection, activity: { kind: "mystery", data: activity.data } };
  }
  return { ...projection, activity };
}

export function decodeRunResumeSnapshot(activeRun: ActiveRunData, generateSeed?: () => number) {
  const saved = activeRun.activity;
  let activity: RunActivity;
  switch (saved.kind) {
    case "shop":
      activity = { kind: saved.kind, data: hydrateShopState(saved.data) };
      break;
    case "alchemist":
      activity = { kind: saved.kind, data: hydrateAlchemistState(saved.data) };
      break;
    case "trinket-shop":
      activity = { kind: saved.kind, data: hydrateTrinketShopState(saved.data) };
      break;
    case "equipment-shop":
      activity = { kind: saved.kind, data: hydrateEquipmentShopState(saved.data) };
      break;
    case "mystery":
      activity = { kind: saved.kind, data: hydrateMysteryVisit(saved.data) };
      break;
    case "rewards": {
      const restored = restorePendingRewardBundle(saved.data);
      activity = {
        kind: "rewards",
        data: {
          state: restored.rewardState ?? createEmptyRewardState(),
          companionCards: restored.companionRewardCards,
        },
      };
      break;
    }
    case "destination":
      activity = { kind: "destination", data: saved.data };
      break;
    case "battle":
    case "campfire":
    case "corruption":
    case "transmutation":
    case "draft-deck":
    case "difficulty-select":
    case "labyrinth-map":
    case "wildwood-removal":
      activity = saved;
      break;
    default:
      throw new Error("Unknown saved activity");
  }
  return {
    progress: createInitialActiveRunFields(activeRun, "knight", generateSeed),
    screen: saved.kind as Screen,
    session: {
      labyrinthMap: activeRun.labyrinthMap,
      labyrinthPendingNode: activeRun.labyrinthPendingNode,
      activeLabyrinthModifiers: activeRun.activeLabyrinthModifiers,
      activeLabyrinthRewardModifiers: activeRun.activeLabyrinthRewardModifiers,
      wildwoodDraft: activeRun.wildwoodDraft,
      starterDraftChoices: activeRun.starterDraftChoices,
      activity,
    },
  };
}
export type DecodedRunResumeSession = ReturnType<typeof decodeRunResumeSnapshot>["session"];
