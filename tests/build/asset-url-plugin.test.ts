import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";
import * as art from "@/lib/game-data/assets.generated";
import { inlineAssetUrls } from "../helpers/asset-url-plugin";

const root = path.resolve(import.meta.dirname, "../..");

it.each(["assets.generated.ts", "boss-idle-assets.ts", "catalog-art.ts"])(
  "leaves no per-file asset imports in %s",
  (file) => {
    const source = readFileSync(path.join(root, "src/lib/game-data", file), "utf8");
    expect(inlineAssetUrls(source, root)).not.toMatch(/from "@\/assets\/|import\.meta\.glob/u);
  },
);

it("keeps Vite's development URLs and rejects missing art", () => {
  expect(art.acidPotion).toBe("/src/assets/optimized/acid-potion.webp");
  expect(() => inlineAssetUrls('export { default as gone } from "@/assets/optimized/gone.webp";', root)).toThrow(
    "Missing imported asset: src/assets/optimized/gone.webp",
  );
});
