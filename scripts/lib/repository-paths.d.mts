export const REPO_ROOT: string;
export const UNCACHED_GIT_OPTIONS: readonly string[];

export function runGit(
  root: string,
  args: string[],
  options?: { uncached?: boolean; stdio?: unknown },
): { status: number | null; stdout: string; stderr: string; error?: Error };

export function readGitStatus(rootDir: string): Array<{ status: string; file: string; from?: string }>;

export function toRepoRelative(
  root: string,
  file: string,
  options?: { onOutside?: "throw" | "keep-relative" | "basename" },
): string;

export function listRepositoryFiles(root: string): string[];

export function expandRepositoryPaths(root: string, paths: string[]): string[];
