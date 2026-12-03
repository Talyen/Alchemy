import { describe, expect, it } from "vitest";
import { buildAgentPlaythroughSummary, renderAgentPlaythroughSummaryMarkdown } from "@/app/playthrough/agent-report";
import {
  buildBattles,
  buildRunOutcomes,
  buildRunProgression,
  buildSurvival,
  distribution,
  selectorForDefeats,
} from "@/app/playthrough/agent-report-metrics";
import { summarizeBrewing } from "@/app/playthrough/brewing-evidence";
import { comparePlaythroughReports } from "@/app/playthrough/report";
import { summarizeProgress } from "@/app/playthrough/progress-telemetry";
import type { CompletedCareer } from "@/app/playthrough/agent-report-types";
import type { CareerResult } from "@/app/playthrough/types";

const config: CareerResult["config"] = {
  seed: 1,
  hero: "knight",
  mode: "campaign",
  difficulty: "difficulty-1",
  runs: 2,
  horizon: 12,
  maxSteps: 10000,
  maxTurns: 100,
  policy: "archetype",
  combatPolicy: "greedy-effective-damage",
};

function career(overrides: Partial<CareerResult> = {}): CareerResult {
  return {
    version: 1,
    config: { ...config, ...overrides.config },
    cohort: "fresh-save",
    status: "completed",
    journal: [
      {
        action: { kind: "play", id: "sunder", score: 4 },
        before: "raw-before-hash",
        after: "raw-after-hash",
        step: 0,
        beforeRevision: 0,
        afterRevision: 1,
        policyDraws: 0,
      },
    ],
    outcomes: [
      { outcome: "defeat", rooms: 10, gold: 12, steps: 10 },
      { outcome: "defeat", rooms: 18, gold: 24, steps: 20 },
    ],
    coverage: {},
    initialSave: {} as CareerResult["initialSave"],
    finalSave: {} as CareerResult["finalSave"],
    elapsedMs: 0,
    timings: { observationMs: 0, actionMs: 0, validationMs: 0, persistenceMs: 0 },
    saveChecks: 1,
    resumeChecks: 0,
    telemetry: {
      anomalies: {} as CareerResult["telemetry"]["anomalies"],
      cards: {},
      economy: [],
      runSnapshots: [],
      battleSnapshots: [],
      battles: [
        { enemy: "forge-golem", boss: true, outcome: "victory", turns: 20, run: 0, room: 9 },
        { enemy: "forge-golem", boss: true, outcome: "defeat", turns: 24, run: 1, room: 18 },
        { enemy: "forge-golem", boss: true, outcome: "victory", turns: 21, run: 0, room: 9 },
        { enemy: "forge-golem", boss: true, outcome: "victory", turns: 22, run: 1, room: 18 },
        { enemy: "forge-golem", boss: true, outcome: "victory", turns: 23, run: 1, room: 18 },
        { enemy: "living-armor", boss: false, outcome: "defeat", turns: 12, run: 0, room: 18 },
        { enemy: "living-armor", boss: false, outcome: "defeat", turns: 13, run: 0, room: 18 },
        { enemy: "living-armor", boss: false, outcome: "defeat", turns: 14, run: 1, room: 18 },
        { enemy: "living-armor", boss: false, outcome: "defeat", turns: 15, run: 1, room: 18 },
        { enemy: "living-armor", boss: false, outcome: "defeat", turns: 16, run: 1, room: 18 },
      ],
      milestones: { "talent:block-to-holy": 0 },
    },
    ...overrides,
  };
}

describe("agent playthrough reports", () => {
  it("derives actionable findings without exposing raw journal evidence", () => {
    const summary = buildAgentPlaythroughSummary([career(), career({ config: { ...config, seed: 2 } })], {
      planned: 2,
      codeIdentity: { head: "head", sourceHash: "hash" },
    });
    const serialized = JSON.stringify(summary);
    const markdown = renderAgentPlaythroughSummaryMarkdown(summary);

    expect(summary.version).toBe(1);
    expect(summary.cohorts[0]?.terminalRooms.mean).toBe(14);
    expect(summary.findings.map((finding) => finding.id)).toEqual(
      expect.arrayContaining(["no-full-victories", "late-run-attrition", "boss-pressure"]),
    );
    expect(summary.artifacts.journals).toBe("career-<index>-<seed>.journal.jsonl");
    expect(serialized).not.toContain("raw-before-hash");
    expect(serialized).not.toContain("raw-after-hash");
    expect(markdown).toContain("# Agent playthrough brief");
    expect(markdown).toContain("alternate combat policies");
  });

  it("retains report aggregates, first-seen order, and distinct career counts", () => {
    const first = career() as CompletedCareer;
    const second = career({ config: { ...config, seed: 2 } }) as CompletedCareer;
    second.telemetry = {
      ...second.telemetry,
      battles: [
        { enemy: "living-armor", boss: true, outcome: "victory", turns: 8, run: 0, room: 3 },
        { enemy: "forge-golem", boss: false, outcome: "defeat", turns: 10, run: 0, room: 4 },
      ],
      milestones: { "talent:a": 3, "talent:b": 1, "equip-trinket:x": 0, "talentless:x": 0, talent: 0 },
    };
    const careers = [first, second];
    const { battles, metrics } = buildBattles(careers);
    expect(metrics).toMatchObject({
      encounters: 12,
      victories: 5,
      defeats: 7,
      meanTurns: 16.5,
      bosses: { encounters: 6, victories: 5, defeats: 1, winRate: 83.33 },
    });
    expect(selectorForDefeats(battles, 18).seeds).toEqual([1]);
    expect(distribution([10, 18, 2, 6])).toEqual({ count: 4, min: 2, q25: 5, median: 8, mean: 9, q75: 12, max: 18 });
    expect(buildRunProgression(careers)).toMatchObject({ improved: 2, worsened: 0, tied: 0, meanRoomDelta: 8 });
    expect(buildRunOutcomes(careers)).toMatchObject([
      { run: 1, runs: 2, defeats: 2, meanRooms: 10 },
      { run: 2, runs: 2, defeats: 2, meanRooms: 18 },
    ]);
    const shorter = career({ outcomes: [{ outcome: "victory", rooms: 2, gold: 0, steps: 1 }] }) as CompletedCareer;
    expect(buildRunOutcomes([first, shorter, career({ outcomes: [] }) as CompletedCareer])).toEqual([
      { run: 1, runs: 2, victories: 1, defeats: 1, victoryRate: 50, meanRooms: 6 },
      { run: 2, runs: 1, victories: 0, defeats: 1, victoryRate: 0, meanRooms: 18 },
    ]);
    const runs = careers.flatMap((entry) =>
      entry.outcomes.map((outcome, run) => ({ ...outcome, run, seed: entry.config.seed })),
    );
    expect(buildSurvival(runs)[10]).toEqual({ room: 10, reached: 4, defeats: 2, denominator: 4, rate: 100 });
    const [progress] = summarizeProgress(careers);
    expect(progress?.mortality[18]).toEqual({ room: 18, reached: 2, defeats: 2, denominator: 4 });
    expect(progress?.bosses).toEqual([
      { enemy: "forge-golem", reachedCareers: 2, careers: 2, encounters: 6, victories: 4 },
      { enemy: "living-armor", reachedCareers: 2, careers: 2, encounters: 6, victories: 1 },
    ]);
    expect(progress?.milestones.find((milestone) => milestone.kind === "talent")).toMatchObject({
      reached: 2,
      meanFirstRunAmongReached: 1.5,
    });
  });

  it("aggregates large completed cohorts without exceeding the argument limit", () => {
    const count = 250_000;
    const values = Array<number>(count).fill(1);
    expect(distribution(values)).toEqual({ count, min: 1, q25: 1, median: 1, mean: 1, q75: 1, max: 1 });
    const outcome = { outcome: "defeat" as const, rooms: 1, gold: 0, steps: 1 };
    const runs = Array.from({ length: count }, (_, run) => ({ ...outcome, run, seed: 1 }));
    expect(buildSurvival(runs)).toEqual([
      { room: 0, reached: count, defeats: 0, denominator: count, rate: 100 },
      { room: 1, reached: count, defeats: count, denominator: count, rate: 100 },
    ]);
    const [progress] = summarizeProgress([career({ outcomes: Array(count).fill(outcome) })]);
    expect(progress?.mortality).toEqual([
      { room: 0, reached: count, defeats: 0, denominator: count },
      { room: 1, reached: count, defeats: count, denominator: count },
    ]);
  });

  it("preserves brewing exposure and paired battle matching in reports", () => {
    const baseline = career();
    baseline.telemetry.brewing = [
      {
        run: 0,
        room: 2,
        activity: "alchemist",
        omittedDecisions: 0,
        opportunities: [
          { kind: "mix", eligible: 1, affordable: 1, beneficial: 0, reasons: ["available", "available", "cost"] },
          { kind: "purchase", eligible: 1, affordable: 0, beneficial: 0, reasons: ["cost"] },
        ],
        decisions: [{ step: 1, kind: "buy-potion", id: "potion", score: 1, goldSpent: 5, deckDelta: 1 }],
      },
      {
        run: 0,
        room: 3,
        activity: "campfire",
        omittedDecisions: 1,
        opportunities: [{ kind: "mix", eligible: 1, affordable: 0, beneficial: 1, reasons: ["cost", "other"] }],
        decisions: [{ step: 2, kind: "mix", id: "mix", score: 1, goldSpent: 0, deckDelta: -1 }],
      },
    ];
    expect(summarizeBrewing([baseline])).toMatchObject({
      recordedCareers: 1,
      missingCareers: 0,
      truncated: true,
      shopVisits: 1,
      campfireVisits: 1,
      goldSpent: 5,
      services: expect.arrayContaining([
        {
          kind: "mix",
          eligibleVisits: 2,
          affordableVisits: 1,
          beneficialVisits: 1,
          used: 1,
          reasons: { available: 1, cost: 2, other: 1 },
        },
        {
          kind: "purchase",
          eligibleVisits: 1,
          affordableVisits: 0,
          beneficialVisits: 0,
          used: 1,
          reasons: { cost: 1 },
        },
      ]),
    });
    const snapshot = (stage: "start" | "settle", run: number, room: number, playerHealth: number) =>
      ({ stage, run, room, playerHealth }) as CareerResult["telemetry"]["battleSnapshots"][number];
    baseline.telemetry.battleSnapshots = [snapshot("start", 0, 1, 100), snapshot("settle", 0, 1, 80)];
    const current = career();
    current.telemetry.battleSnapshots = [
      snapshot("settle", 1, 1, 60),
      snapshot("start", 0, 1, 100),
      snapshot("settle", 0, 1, 70),
      snapshot("settle", 0, 1, 10),
      snapshot("start", 1, 1, 100),
      snapshot("start", 2, 2, 100),
    ];
    const metrics = comparePlaythroughReports([baseline], [current])[0]!.metrics;
    expect(metrics.find((metric) => metric.metric === "netHealthLostPerBattle")?.meanDelta).toBe(15);
  });

  it("reports worker failures separately from gameplay defeats", () => {
    const summary = buildAgentPlaythroughSummary([career()], {
      planned: 2,
      workerFailures: ["worker timed out after bounded execution"],
    });

    expect(summary.incomplete).toBe(0);
    expect(summary.findings[0]?.id).toBe("worker-failures");
    expect(summary.findings[0]?.evidence.failure1).toContain("timed out");
  });

  it("excludes careers without paired battle health evidence from that metric", () => {
    const snapshot = (stage: "start" | "settle", playerHealth: number) =>
      ({ stage, run: 0, room: 1, playerHealth }) as CareerResult["telemetry"]["battleSnapshots"][number];
    const baseline = [career(), career({ config: { ...config, seed: 2 } })];
    const current = [career(), career({ config: { ...config, seed: 2 } })];
    baseline[0]!.telemetry.battleSnapshots = [snapshot("start", 100), snapshot("settle", 80)];
    current[0]!.telemetry.battleSnapshots = [snapshot("start", 100), snapshot("settle", 70)];
    current[1]!.telemetry.battleSnapshots = [snapshot("start", 100), snapshot("settle", 50)];

    const metric = comparePlaythroughReports(baseline, current)[0]!.metrics.find(
      ({ metric }) => metric === "netHealthLostPerBattle",
    );
    expect(metric).toMatchObject({ careers: 1, meanDelta: 10, standardError: null });

    baseline[0]!.telemetry.battleSnapshots = [];
    const missing = comparePlaythroughReports(baseline, current)[0]!.metrics.find(
      ({ metric }) => metric === "netHealthLostPerBattle",
    );
    expect(missing).toMatchObject({ careers: 0, meanDelta: null, standardError: null });
  });
});

describe("playthrough evidence integrity", () => {
  it("keeps endless horizons out of campaign defeat findings", () => {
    const result = career({
      config: { ...config, mode: "wildwood" },
      outcomes: [{ outcome: "horizon", rooms: 12, steps: 100, gold: 10 }],
    });
    const summary = buildAgentPlaythroughSummary([result]);
    expect(summary.cohorts[0]?.outcomes).toEqual({ horizon: 1 });
    expect(summary.findings.some(({ id }) => id === "no-full-victories")).toBe(false);
  });

  it("includes a shop Brew in exposure, coverage and paired service totals", () => {
    const baseline = career();
    baseline.telemetry.brewing = [];
    const current = career();
    current.telemetry.brewing = [
      {
        run: 0,
        room: 1,
        activity: "alchemist",
        omittedDecisions: 0,
        opportunities: [{ kind: "brew", eligible: 3, affordable: 3, beneficial: 1, reasons: ["available"] }],
        decisions: [{ kind: "brew", id: "health-potion", score: 2, step: 1, deckDelta: 1, goldSpent: 8 }],
      },
    ];
    const summary = buildAgentPlaythroughSummary([current]);
    expect(summary.cohorts[0]?.brewing.services).toContainEqual(
      expect.objectContaining({
        kind: "brew",
        used: 1,
        eligibleVisits: 1,
        affordableVisits: 1,
        beneficialVisits: 1,
      }),
    );
    expect(summary.findings.some(({ id }) => id === "brewing-exposure")).toBe(false);
    expect(
      comparePlaythroughReports([baseline], [current])[0]?.metrics.find(({ metric }) => metric === "brewingServices"),
    ).toMatchObject({ careers: 1, meanDelta: 1 });
  });

  it("excludes missing and truncated brewing evidence from paired spending and use", () => {
    const missing = career();
    const truncated = career();
    truncated.telemetry.brewing = [];
    truncated.telemetry.brewingTruncated = true;
    const measured = career();
    measured.telemetry.brewing = [];
    for (const incomplete of [missing, truncated]) {
      const metrics = comparePlaythroughReports([measured], [incomplete])[0]!.metrics;
      for (const metric of ["brewingGoldSpent", "brewingServices"])
        expect(metrics.find((entry) => entry.metric === metric)).toMatchObject({ careers: 0, meanDelta: null });
    }
  });

  it("pairs equivalent scenario objects regardless of JSON field order", () => {
    const original = career();
    const { seed, ...rest } = original.config;
    const reordered = career({ config: { ...rest, seed } });
    expect(
      comparePlaythroughReports([original], [reordered])[0]?.metrics.find(({ metric }) => metric === "rooms")
        ?.meanDelta,
    ).toBe(0);
  });

  it("only reports hero variance across distinct measured victory rates", () => {
    const knight = career();
    const wizard = career({ config: { ...config, hero: "wizard" } });
    const hasVariance = () =>
      buildAgentPlaythroughSummary([knight, wizard]).findings.some(({ id }) => id === "hero-variance");
    expect(hasVariance()).toBe(false);
    knight.outcomes[0]!.outcome = "victory";
    expect(hasVariance()).toBe(true);
    wizard.status = "incomplete";
    expect(hasVariance()).toBe(false);
  });

  it("counts all worker failures while keeping error samples bounded", () => {
    const summary = buildAgentPlaythroughSummary([], { workerFailures: ["one", "two", "three", "four"] });
    const finding = summary.findings.find(({ id }) => id === "worker-failures");
    expect(finding?.claim).toMatch(/4 worker failures/);
    expect(Object.keys(finding!.evidence)).toHaveLength(3);
  });

  it("leaves average combat turns unmeasured when one career recorded no battles", () => {
    const baseline = career();
    baseline.telemetry.battles = [];
    const metrics = comparePlaythroughReports([baseline], [career()])[0]!.metrics;
    expect(metrics.find(({ metric }) => metric === "combatTurns")).toMatchObject({ careers: 0, meanDelta: null });
  });
});
