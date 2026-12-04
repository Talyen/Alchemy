import type { LucideIcon } from "lucide-react";
import * as talentIcons from "./talent-icon-set";
import type { TalentDefinition } from "@/lib/game-data";
import { keywordIcons } from "./metadata";

export const TALENT_ICONS = { ...talentIcons } satisfies Record<string, LucideIcon>;
export type TalentIconId = keyof typeof TALENT_ICONS;

export function getTalentIcon(talent: Pick<TalentDefinition, "icon" | "keywordId">): LucideIcon {
  const catalogIcon =
    talent.icon && Object.hasOwn(TALENT_ICONS, talent.icon) ? TALENT_ICONS[talent.icon as TalentIconId] : undefined;
  return catalogIcon ?? keywordIcons[talent.keywordId];
}
