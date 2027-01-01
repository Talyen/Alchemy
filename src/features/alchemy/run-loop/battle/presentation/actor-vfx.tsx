import { type ComponentProps } from "react";
import { useShallow } from "zustand/react/shallow";
import { ArtPanel } from "@/features/alchemy/run-loop/battle/presentation/ui/actor-panel";
import { CompanionPanel } from "@/features/alchemy/run-loop/battle/presentation/ui/companion-panel";
import { useUiStore } from "@/features/alchemy/shared/stores/react/ui-store";
import type { CombatImpactCue } from "@/features/alchemy/shared/types";
import { useStore } from "zustand";
import type { BattlePresentationStore } from "../battle-presentation-store";
import { CompanionActionMotion } from "./ui/companion-action-motion";

type ShakingArtPanelProps = Omit<
  ComponentProps<typeof ArtPanel>,
  | "impactCue"
  | "attackToken"
  | "blockedToken"
  | "castToken"
  | "dodgeToken"
  | "shimmerActive"
  | "shimmerToken"
  | "onHoverShimmer"
> & {
  presentation: BattlePresentationStore;
  side: "player" | "enemy";
  shimmerId: string;
};

function fullyBlockedSequence(cue: CombatImpactCue | null): number {
  return cue && !cue.healthLost && !cue.periodic ? cue.sequence : 0;
}

export function ShakingArtPanel({ presentation, side, shimmerId, ...props }: ShakingArtPanelProps) {
  const feedback = useStore(
    presentation,
    useShallow((s) => ({
      blockedToken: fullyBlockedSequence(side === "player" ? s.enemyImpactCue : s.playerImpactCue),
      impactCue: side === "player" ? s.playerImpactCue : s.enemyImpactCue,
      attackToken: side === "player" ? s.playerAttackToken : s.enemyAttackToken,
      castToken: side === "player" ? s.playerCastToken : s.enemyCastToken,
      dodgeToken: side === "player" ? s.playerDodgeToken : s.enemyDodgeToken,
    })),
  );
  const shimmerActive = useUiStore((s) => s.shimmerState?.cardId === shimmerId);
  const shimmerToken = useUiStore((s) => (s.shimmerState?.cardId === shimmerId ? s.shimmerState.token : undefined));
  const onHoverShimmer = useUiStore((s) => s.maybeTriggerShimmer);

  return (
    <ArtPanel
      {...props}
      side={side}
      shimmerId={shimmerId}
      {...feedback}
      shimmerActive={shimmerActive}
      shimmerToken={shimmerToken}
      onHoverShimmer={onHoverShimmer}
    />
  );
}

export function ShakingCompanionPanel({
  presentation,
  inactive = false,
  ...props
}: Omit<ComponentProps<typeof CompanionPanel>, "shaking" | "origin"> & {
  presentation: BattlePresentationStore;
  inactive?: boolean;
}) {
  const shaking = useStore(presentation, (s) => s.companionShaking);
  const origin = useStore(presentation, (s) =>
    s.summonOrigin?.companionId === props.companion.id ? s.summonOrigin : null,
  );
  const cue = useStore(presentation, (s) =>
    !inactive && s.companionActionCue?.companionId === props.companion.id ? s.companionActionCue : null,
  );
  return (
    <CompanionActionMotion cue={cue}>
      <CompanionPanel {...props} origin={origin} shaking={shaking} />
    </CompanionActionMotion>
  );
}
