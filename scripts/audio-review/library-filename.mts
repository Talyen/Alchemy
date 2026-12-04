import path from "node:path";

export function parseLibraryFilename(file: string) {
  const [originalName, pack, assetId] = path.basename(file, path.extname(file)).split("__");
  if (!pack || !assetId) throw new Error(`Candidate filename identity mismatch: ${file}`);
  return { originalName, pack, assetId };
}
