import { createRunStreamRng, type Rng } from "@/lib/rng";

export function seededRng(seed = 42): Rng {
  return createRunStreamRng(seed, "world");
}

/** Consume scripted rolls in order, then take the usual failed-roll path. */
export function sequenceRng(...values: number[]): Rng {
  let index = 0;
  return () => values[index++] ?? 0.99;
}
