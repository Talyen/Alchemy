import { titleFromSlug } from "../catalog-title";
import type { KeywordId } from "../types";

export interface HealthThresholdBonus {
  threshold: number;
  amount: number;
}

export interface AdditiveTalentBonus {
  kind: "add";
  amount: number;
}

export type TalentBonus =
  | null
  | number
  | boolean
  | HealthThresholdBonus
  | HealthThresholdBonus[]
  | Record<string, number>
  | AdditiveTalentBonus;

export function add(amount: number): AdditiveTalentBonus {
  return { kind: "add", amount };
}

export function isAdditiveBonus(value: TalentBonus): value is AdditiveTalentBonus {
  return typeof value === "object" && value !== null && "kind" in value && value.kind === "add";
}

// Slugs are stable save identifiers. Supply a separate name when the display title differs.
export function talentFor(keywordId: KeywordId) {
  return <Effects extends Record<string, TalentBonus>>(
    identity: string | readonly [slug: string, name: string],
    icon: string,
    description: string,
    effects: Effects,
  ) => {
    const [slug, name] = typeof identity === "string" ? [identity, titleFromSlug(identity)] : identity;
    return { id: `${keywordId}-${slug}`, keywordId, name, icon, description, effects };
  };
}
