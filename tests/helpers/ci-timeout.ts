/** Vitest and Node subprocesses both use zero to disable the local deadline in CI. */
export function ciTimeout(milliseconds: number): number {
  return process.env.CI ? 0 : milliseconds;
}
