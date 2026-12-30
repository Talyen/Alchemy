import { existsSync, globSync } from "node:fs";
import path from "node:path";
import type { Plugin } from "vitest/config";

const ART_BARREL_EXPORT = /export \{ default as (\w+) \} from "@\/(assets\/[^"]+\.(?:webp|png|jpg))";/gu;
const MEDIA_GLOB =
  /import\.meta\.glob<string>\(\s*"(\/src\/assets\/[^"]+\.(?:webp|png|jpg|mp4))",\s*\{\s*eager: true,\s*import: "default",?\s*\}\s*\)/gu;

/** Replace static art and video imports with the URLs that Vite would have produced. */
export function inlineAssetUrls(code: string, root: string): string {
  return code
    .replace(ART_BARREL_EXPORT, (_, name: string, file: string) => {
      if (!existsSync(path.join(root, "src", file))) throw new Error(`Missing imported asset: src/${file}`);
      return `export const ${name} = ${JSON.stringify(`/src/${file}`)};`;
    })
    .replace(MEDIA_GLOB, (_, pattern: string) => {
      const files = globSync(pattern.slice(1), { cwd: root }).map((file) => `/${file.replaceAll("\\", "/")}`);
      return JSON.stringify(Object.fromEntries(files.sort().map((file) => [file, file])));
    });
}

/**
 * Unit tests only need asset URLs. Without this, every test file evaluates one
 * module per image, and Vitest's module cache reads all boss videos (over
 * 400 MB) to compute their cache keys, adding about 25 seconds to a run.
 *
 * Vitest includes plugin names in its cache keys, so change the name when the output changes.
 */
export function assetUrlPlugin(): Plugin {
  let root = "";
  return {
    name: "alchemy:test-asset-urls-v1",
    enforce: "pre",
    configResolved(config) {
      root = config.root;
    },
    transform: {
      filter: { id: /\/src\/lib\/game-data\/[\w.-]+\.ts$/u, code: /@\/assets\/|import\.meta\.glob/u },
      handler(code) {
        return { code: inlineAssetUrls(code, root), map: null };
      },
    },
  };
}
