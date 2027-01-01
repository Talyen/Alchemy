export const UNFINISHED_GIT_STATES: string[];
export function syncWorkspace(root: string): { updated: boolean; message: string } | null;
export function reportPackages(root: string): void;
