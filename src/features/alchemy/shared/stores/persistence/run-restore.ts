import type { ActiveRunData, EquipmentShopState, TrinketShopState } from "@/lib/active-run-session";
import { readActivityData, repairShopOfferings, shopItemSlotKey } from "@/lib/active-run-session";
import { trinketLibrary } from "@/lib/game-data";
import { gearDefinitions, getOwnedUniqueDefinitionIds } from "@/lib/gear";
import { ROUTE_SCREENS } from "@/lib/routing";
import { snapshotReadonlyValue } from "../session/readonly-view";
import { restoreActiveBattle } from "./battle-restore";
import { gameplayDraftRuntime, type GameplayDraft } from "../session/gameplay-command";
import { decodeRunResumeSnapshot, type DecodedRunResumeSession } from "./run-resume-codec";
import {
  abandonMysteryDestinationVisit,
  clearMysteryVisitState,
  clearTransientSession,
  initializeActiveRun,
  initializeFromResumeSnapshot,
  rebindLiveRunMeta,
  setActiveLabyrinthModifiers,
  setActiveLabyrinthPendingNode,
  setSelectedLabyrinthNodeId,
  setActiveLabyrinthRewardModifiers,
  setLabyrinthMap,
  setRunProgressActivity,
  setScreen,
  setStarterDraftChoices,
  setWildwoodDraft,
} from "../commands/run-session-write-port";

/** Owned stock is withdrawn, but what was bought here stays on the shelf as sold. */
function repairRestoredTrinketShop(state: TrinketShopState, ownedIds: readonly string[]): TrinketShopState {
  const owned = new Set(ownedIds);
  const repaired = repairShopOfferings(
    state.trinkets,
    state.purchasedSlotKeys,
    (trinket, index) => !owned.has(trinket.id) || state.purchasedSlotKeys.includes(shopItemSlotKey(trinket.id, index)),
    (trinket, index) => shopItemSlotKey(trinket.id, index),
  );
  const hasUnownedTrinket = trinketLibrary.some((trinket) => !owned.has(trinket.id));
  return {
    ...state,
    trinkets: repaired.items,
    purchasedSlotKeys: repaired.purchasedSlotKeys,
    refreshesLeft: hasUnownedTrinket ? state.refreshesLeft : 0,
  };
}

function repairRestoredEquipmentShop(
  state: EquipmentShopState,
  inventories: GameplayDraft["gear"]["inventories"],
): EquipmentShopState {
  const ownedUniques = getOwnedUniqueDefinitionIds(inventories);
  const repaired = repairShopOfferings(
    state.gear,
    state.purchasedSlotKeys,
    (instance) =>
      state.purchasedSlotKeys.includes(instance.instanceId) ||
      gearDefinitions[instance.definitionId]?.rarity !== "unique" ||
      !ownedUniques.has(instance.definitionId),
    (instance) => instance.instanceId,
  );
  return { ...state, gear: repaired.items, purchasedSlotKeys: repaired.purchasedSlotKeys };
}

function restoreRunSession(draft: GameplayDraft, decoded: DecodedRunResumeSession): void {
  if (decoded.labyrinthMap) setLabyrinthMap(draft, decoded.labyrinthMap);
  setActiveLabyrinthModifiers(draft, decoded.activeLabyrinthModifiers);
  setActiveLabyrinthRewardModifiers(draft, decoded.activeLabyrinthRewardModifiers);
  setActiveLabyrinthPendingNode(draft, decoded.labyrinthPendingNode);
  setWildwoodDraft(draft, decoded.wildwoodDraft);
  setStarterDraftChoices(draft, decoded.starterDraftChoices);
  draft.session.activity = decoded.activity;
  const activity = draft.session.activity;
  if (activity.kind === "trinket-shop") {
    activity.data = repairRestoredTrinketShop(activity.data, draft.gear.ownedTrinketIds);
  }
  if (activity.kind === "equipment-shop") {
    activity.data = repairRestoredEquipmentShop(activity.data, draft.gear.inventories);
  }
}

export function applyRestoreRunToDraft(draft: GameplayDraft, activeRun: ActiveRunData | null): void {
  // Decode and rebind only owned data: Immer also freezes unchanged nested
  // branches, including pending battle effects and direct visit payloads.
  activeRun = activeRun ? snapshotReadonlyValue(activeRun) : null;
  clearTransientSession(draft);
  const decoded = activeRun ? decodeRunResumeSnapshot(activeRun, gameplayDraftRuntime(draft).generateRunSeed) : null;
  if (decoded) initializeFromResumeSnapshot(draft, decoded.progress);
  else initializeActiveRun(draft, null);

  if (!activeRun || !decoded) return;
  restoreRunSession(draft, decoded.session);
  restoreActiveBattle(draft, activeRun.activity.kind === "battle" ? activeRun.activity.data.battleState : null);
  const resumeScreen = decoded.screen;
  if (resumeScreen) setScreen(draft, resumeScreen);
  const mysteryEvent = readActivityData(draft.session.activity, "mystery").mysteryEvent;
  if (resumeScreen === "mystery" && !mysteryEvent) {
    if (activeRun.contentSystemType === "labyrinth") {
      // Leave the unresolved room available for re-entry, as for an abandoned Corruption visit.
      clearMysteryVisitState(draft);
      setActiveLabyrinthPendingNode(draft, null);
      setSelectedLabyrinthNodeId(draft, null);
      setRunProgressActivity(draft, "labyrinth-map");
      setScreen(draft, ROUTE_SCREENS.LABYRINTH_MAP);
    } else {
      abandonMysteryDestinationVisit(draft);
      clearMysteryVisitState(draft);
      setRunProgressActivity(draft, "destination");
      setScreen(draft, ROUTE_SCREENS.DESTINATION);
    }
  }
  rebindLiveRunMeta(draft);
}
