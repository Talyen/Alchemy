export const REQUIRED_PLAN_KEYS: readonly string[];
export const PLAN_STATUSES: readonly string[];
export const PLAN_STALE_DAYS: number;
export const PLANS_DIR: string;
export function rejectSymlinkedPlanDirectory(plansDir: string): void;

export function isoDate(value: string): Date | null;
