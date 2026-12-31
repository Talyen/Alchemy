import type { BattleCard } from "@/lib/game-data";
import { DistillBrew } from "./brewing/distill-brew";
import { MixBrew } from "./brewing/mix-brew";
import { AlchemistRecipeBrew, CampfireRecipeBrew } from "./brewing/recipe-brew";
import type { BrewPreparationProps } from "./brewing/use-brew-preparation";

const EMPTY_OFFERS: BattleCard[] = [];
const notPending = () => false;

type BrewPotionPanelProps = Pick<BrewPreparationProps, "deck" | "onConfirm" | "onBack"> &
  Partial<BrewPreparationProps> &
  // Distilling is only offered by the Alchemist.
  ({ kind: "new" | "combine"; variant?: "campfire" | "alchemist" } | { kind: "strengthen"; variant: "alchemist" });

/** Prepare one Potion operation at the Campfire or the Alchemist's Shop. */
export function BrewPotionPanel({ kind, variant = "campfire", ...props }: BrewPotionPanelProps) {
  const preparation: BrewPreparationProps = {
    offers: EMPTY_OFFERS,
    price: 0,
    gold: 0,
    selectionSound: "selection",
    isProgressSavePending: notPending,
    ...props,
  };
  if (kind === "combine") return <MixBrew {...preparation} variant={variant} />;
  if (kind === "strengthen") return <DistillBrew {...preparation} />;
  return variant === "alchemist" ? <AlchemistRecipeBrew {...preparation} /> : <CampfireRecipeBrew {...preparation} />;
}
