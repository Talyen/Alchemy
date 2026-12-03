import { Feather } from "lucide-react";
import { PHOENIX_FEATHER_REVIVE_PERCENT } from "@/lib/game-constants";

export const phoenixFeatherStatus = {
  label: "Phoenix Feather",
  description: `Phoenix Feather revives you once at ${PHOENIX_FEATHER_REVIVE_PERCENT}% of max Health.`,
  colorClass: "text-orange-300",
  shineColors: ["#fdba74", "#ea580c", "#fdba74"],
  textShineColors: ["#fdba74", "color-mix(in srgb, #fdba74 55%, transparent)"],
  icon: Feather,
} as const;
