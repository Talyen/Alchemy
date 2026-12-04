import { bossIdleCatalog } from "../../src/lib/game-data/boss-idle-catalog.ts";
import { validateRegistryEntries } from "./registry-validation.mjs";

export const bossIdleMasters = Object.entries(bossIdleCatalog).flatMap(([id, { masterTitle, clips }]) =>
  Array.from({ length: clips }, (_, index) => ({
    source: `Animations/Bosses/${masterTitle} - Idle ${index + 1}.mp4`,
    target: `${id}-idle-${index + 1}.mp4`,
  })),
);

// Largest first: one native-resolution interpolation supplies the filtered smaller variants.
const bossIdleWidths = [1920, 1280, 640];
export const bossIdleAssets = bossIdleMasters.flatMap((asset) =>
  bossIdleWidths.map((width) => ({
    ...asset,
    target: width === 1920 ? asset.target : asset.target.replace(".mp4", `-${width}.mp4`),
    width,
  })),
);

export function validateBossIdleRegistry() {
  return validateRegistryEntries(bossIdleAssets, {
    targetKey: "target",
    allowSourceAliases: true,
    sourcePattern: /\.mp4$/iu,
    targetPattern: /^[a-z0-9-]+\.mp4$/u,
    label: "Boss idle asset registry",
    caseInsensitiveDuplicates: true,
  });
}
