import type { EnemyDescriptionContext } from "@/lib/battle";
import type { RefObject } from "react";
import { ShineBorder } from "@/components/ui/shine-border";
import type { EncounterCombatTraitId } from "@/lib/content-systems/types";
import type { BestiaryEntry } from "@/lib/game-data";
import { cn } from "@/lib/utils";
import { SHINE_PALETTES } from "../../../../shared/config/index";
import { DescriptionLines } from "../../../../shared/ui/cards/card-description-ui";
import { EnemyTooltip } from "../../../../shared/ui/tooltips/enemy-tooltip";
import { TooltipHeader } from "../../../../shared/ui/tooltips/tooltip-panel";
import { PortaledTooltip } from "../../../../shared/ui/tooltips/portaled-tooltip";

const ACTOR_PANEL_CONFIG = {
  deathDoorShineDurationSeconds: 4,
  deathDoorArtBorderWidth: 3,
  deathDoorStatsBorderWidth: 2,
  turnActiveShineDurationSeconds: 4,
  turnActiveArtBorderWidth: 3,
} as const;

export function ActorTooltip({
  title,
  descriptionLines,
  enemyDescriptionContext,
  currentEnemy,
  activeLabyrinthModifiers,
  triggerRef,
  visible,
}: {
  title: string;
  descriptionLines: string[] | undefined;
  enemyDescriptionContext?: EnemyDescriptionContext | undefined;
  currentEnemy: BestiaryEntry | undefined;
  activeLabyrinthModifiers?: EncounterCombatTraitId[] | undefined;
  triggerRef: RefObject<HTMLElement | null>;
  visible: boolean;
}) {
  if (currentEnemy) {
    return (
      <EnemyTooltip
        entry={currentEnemy}
        enemyDescriptionContext={enemyDescriptionContext}
        labyrinthModifiers={activeLabyrinthModifiers ?? []}
        triggerRef={triggerRef}
        visible={visible}
        // Beside the portrait, so Health and statuses below it stay readable.
        // Long traits wrap into that gap. At large display sizes it overlaps the enemy's
        // own artwork rather than flipping over the hero.
        placement="side-end"
        horizontalInset={16}
        maxWidthFraction={0.2}
        allowFlip={false}
      />
    );
  }

  if (!descriptionLines) return null;
  return (
    <PortaledTooltip triggerRef={triggerRef} visible={visible}>
      <TooltipHeader>{title}</TooltipHeader>
      <DescriptionLines lines={descriptionLines} idPrefix={`enemy-${title}`} />
    </PortaledTooltip>
  );
}

export function ArtTurnActiveBorder({
  side,
  active,
  urgentHide = false,
  shineColor,
  testId,
}: {
  side: "player" | "enemy";
  active: boolean;
  urgentHide?: boolean;
  shineColor?: readonly string[] | undefined;
  testId?: string;
}) {
  const palette = shineColor ?? SHINE_PALETTES.turnEnemy;
  const resolvedTestId = testId ?? (side === "player" ? "turn-badge-player" : "turn-badge-enemy");
  return (
    <ShineBorder
      data-testid={resolvedTestId}
      data-active={active ? "true" : "false"}
      borderWidth={ACTOR_PANEL_CONFIG.turnActiveArtBorderWidth}
      duration={ACTOR_PANEL_CONFIG.turnActiveShineDurationSeconds}
      shineColor={palette}
      className={cn(
        "z-[5] rounded-shell-hero transition-opacity",
        urgentHide ? "duration-150" : "duration-500",
        active ? "opacity-100" : "opacity-0",
      )}
    />
  );
}

export function ArtDeathDoorBorder() {
  return (
    <ShineBorder
      borderWidth={ACTOR_PANEL_CONFIG.deathDoorArtBorderWidth}
      duration={ACTOR_PANEL_CONFIG.deathDoorShineDurationSeconds}
      shineColor={SHINE_PALETTES.deathsDoorArt}
      className="z-10 rounded-shell-hero"
    />
  );
}

export function StatsDeathDoorBorder() {
  return (
    <ShineBorder
      borderWidth={ACTOR_PANEL_CONFIG.deathDoorStatsBorderWidth}
      duration={ACTOR_PANEL_CONFIG.deathDoorShineDurationSeconds}
      shineColor={SHINE_PALETTES.deathsDoorStats}
      className="rounded-shell-inner"
    />
  );
}
