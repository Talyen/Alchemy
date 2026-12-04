export function talentCategoryButtonName(keyword: string): string {
  return `Select ${keyword} Talents`;
}

export type BattleProgressState = "pending" | "stage-ready" | "battle-over";

export function battleProgressState(battleOver: boolean, markCount: number, beforeCount: number): BattleProgressState {
  if (battleOver) return "battle-over";
  if (markCount > beforeCount) return "stage-ready";
  return "pending";
}

export function requirePositiveFiniteObservation(name: string, value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid performance observation ${name}: ${String(value)}`);
  }
  return value;
}

function measurementSetting(key: "PERF_MEASURE_MS" | "PERF_MIN_FRAMES", fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined) return fallback;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`${key} must be a positive integer`);
  return value;
}

export function measurementDuration(defaultMs = 15_000): number {
  return measurementSetting("PERF_MEASURE_MS", defaultMs);
}

export function minimumMeasuredFrames(defaultFrames = 250): number {
  return measurementSetting("PERF_MIN_FRAMES", defaultFrames);
}
