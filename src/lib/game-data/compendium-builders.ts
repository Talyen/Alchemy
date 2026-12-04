import { getCatalogArt } from "./assets";
import { titleFromSlug } from "./catalog-title";
import type { BestiaryEntry, EnemyTrait, EnemyType } from "./types";

const ENEMY_SUBTITLES = { boss: "Boss", normal: "Normal", elite: "Elite" } as const;

export function trait(
  id: string,
  title: string,
  description: string,
  polarity: "positive" | "negative" = "positive",
): BestiaryEntry["traits"][number] {
  return { id, title, description, polarity };
}

export function enemyOfType<const Type extends EnemyType>(enemyType: Type) {
  return <const Id extends string>(
    id: Id,
    abilityIds: [string, string, string],
    traits: [positive: EnemyTrait, negative: EnemyTrait],
    { title, art }: Partial<Pick<BestiaryEntry, "title" | "art">> = {},
  ): BestiaryEntry & { id: Id; enemyType: Type } => ({
    id,
    enemyType,
    title: title ?? titleFromSlug(enemyType === "boss" ? `the-${id}` : id),
    art: art ?? getCatalogArt(id),
    subtitle: ENEMY_SUBTITLES[enemyType],
    descriptionLines: [],
    traits: traits.map((entry) => ({ ...entry })),
    abilityIds,
  });
}
