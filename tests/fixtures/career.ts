import type { CareerConfig } from "@/app/playthrough/types";

export function careerConfig(overrides: Partial<CareerConfig> = {}): CareerConfig {
  return {
    seed: 1,
    hero: "knight",
    mode: "campaign",
    difficulty: "difficulty-1",
    runs: 1,
    horizon: 4,
    maxSteps: 100,
    maxTurns: 100,
    policy: "archetype",
    combatPolicy: "greedy-effective-damage",
    ...overrides,
  };
}
