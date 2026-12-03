export function readArtManifest(manifestPath: string): Promise<Record<string, string | { hash: string }>>;
export function syncArtBarrels(options?: { check?: boolean }): Promise<void>;
