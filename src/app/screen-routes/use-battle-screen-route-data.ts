import { useStore } from "zustand";
import type { BattlePresentationStore } from "@/features/alchemy/run-loop/battle/battle-presentation-store";
import type { CombatFeedbackState } from "@/features/alchemy/run-loop/battle/combat-feedback";
import type { BattleSnapshot } from "@/lib/battle";
import { useMemo, useState } from "react";
import { useActiveRunBoons } from "@/features/alchemy/shared/stores/react/use-run-reads";
import { useRunSessionBattleContext } from "@/features/alchemy/shared/stores/react/use-run-reads";
import type { BattleScreenData } from "@/features/alchemy/run-loop/screens/battle-screen/types";

function withCompanionVitals(battle: BattleSnapshot, vitals: CombatFeedbackState["companionVitals"]): BattleSnapshot {
  if (!vitals) return battle;
  const { enemyBlock, ...health } = vitals;
  return { ...battle, ...health, enemyMitigation: { ...battle.enemyMitigation, block: enemyBlock } };
}

export function useBattleScreenRouteData(presentation: BattlePresentationStore) {
  const {
    battle: { battleState, hasActiveBattle },
    activeLabyrinthModifiers,
  } = useRunSessionBattleContext();
  const displayedBattle = useStore(presentation, (state) => state.displayedBattle);
  const companionVitals = useStore(presentation, (state) => state.companionVitals);
  const runBoons = useActiveRunBoons();
  const battleScreenData: BattleScreenData = useMemo(
    () => ({
      battleState: withCompanionVitals(displayedBattle ?? battleState, companionVitals),
      activeLabyrinthModifiers,
      runBoons,
    }),
    [battleState, displayedBattle, companionVitals, activeLabyrinthModifiers, runBoons],
  );

  // Settlement removes combat immediately; the outgoing route keeps its final
  // display through the victory delay and fade, just like other activity routes.
  const [shown, setShown] = useState(battleScreenData);
  if (hasActiveBattle && shown !== battleScreenData) setShown(battleScreenData);
  else if (!hasActiveBattle && displayedBattle !== null && shown.battleState !== displayedBattle)
    setShown({ ...shown, battleState: displayedBattle });

  return {
    battleScreenData: hasActiveBattle ? battleScreenData : shown,
    inputBattleState: battleState,
    hasActiveBattle,
  };
}
