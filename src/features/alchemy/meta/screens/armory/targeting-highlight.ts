// Module-private: reached through targetingRingClass below. Production parts
// import the classifier, never the raw ring sets.
const VALID_TARGET_RING = "ring-2 ring-emerald-400/70 hover:ring-emerald-300";
const VALID_TARGET_SHADOW = "shadow-[0_0_0_1px_rgba(134,239,172,0.38),0_0_10px_rgba(34,197,94,0.16)]";
const SALVAGE_TARGET_RING = "ring-2 ring-red-400/70 hover:ring-red-300";
const SALVAGE_TARGET_SHADOW = "shadow-[0_0_0_1px_rgba(248,113,113,0.38),0_0_10px_rgba(239,68,68,0.16)]";

/** Fades items the active currency or salvage cannot use; they keep their tooltip and its reason. */
export const untargetableClass = "opacity-45 grayscale";

export function targetingRingClass(mode: "salvage" | "currency" | null): string[] {
  if (mode === "salvage") return [SALVAGE_TARGET_RING, SALVAGE_TARGET_SHADOW, "rounded-shell-hero"];
  if (mode === "currency") return [VALID_TARGET_RING, VALID_TARGET_SHADOW, "rounded-shell-hero"];
  return [];
}
