import { phaseAtTime, type FrameSampleRaw } from "./metrics";

interface TraceEvent {
  name?: string;
  cat?: string;
  ph?: string;
  ts?: number;
  dur?: number;
  pid?: number;
  tid?: number;
  args?: { data?: { url?: string; functionName?: string; lineNumber?: number } };
}

interface Slice {
  start: number;
  end: number;
  name: string;
  category: string;
  source: string;
}

export interface SlowFrameInsight {
  timeMs: number;
  gapMs: number;
  phases: string[];
  work: Array<{ name: string; category: string; source: string; selfMs: number }>;
  unaccountedMs: number;
}

export interface TraceInsight {
  status: "available" | "unavailable";
  reason?: string;
  slowFrames: SlowFrameInsight[];
}

function isTraceEvent(value: unknown): value is TraceEvent {
  return value !== null && typeof value === "object";
}

export function summarizeTrace(parsed: unknown, sample: FrameSampleRaw): TraceInsight {
  const raw = Array.isArray(parsed) ? parsed : (parsed as { traceEvents?: unknown } | null)?.traceEvents;
  if (!Array.isArray(raw)) return { status: "unavailable", reason: "Unrecognized trace format", slowFrames: [] };
  const events: unknown[] = raw;
  const start = events.find(
    (event): event is TraceEvent =>
      isTraceEvent(event) && event.name === "alchemy-perf-window-start" && Number.isFinite(event.ts),
  );
  const end = events.find(
    (event): event is TraceEvent =>
      isTraceEvent(event) &&
      event.name === "alchemy-perf-window-end" &&
      event.pid === start?.pid &&
      event.tid === start?.tid &&
      Number.isFinite(event.ts),
  );
  if (
    !start ||
    !end ||
    start.ts === undefined ||
    end.ts === undefined ||
    end.ts <= start.ts ||
    start.pid === undefined ||
    start.tid === undefined
  ) {
    return { status: "unavailable", reason: "Missing measured-window trace markers", slowFrames: [] };
  }
  const gaps = (sample.frameGaps ?? [])
    .filter((gap) => Number.isFinite(gap.startTime) && Number.isFinite(gap.duration) && gap.duration > 20)
    .sort((a, b) => b.duration - a.duration)
    .slice(0, 20);
  if (!gaps.length) return { status: "available", slowFrames: [] };
  const firstFrameStart = Math.min(...gaps.map((gap) => gap.startTime));
  const lastFrameEnd = Math.max(...gaps.map((gap) => gap.startTime + gap.duration));
  const origin = start.ts;
  const slices: Slice[] = [];
  const stack: TraceEvent[] = [];
  const append = (event: TraceEvent, endUs: number) => {
    if (event.ts === undefined || !Number.isFinite(endUs) || endUs <= event.ts) return;
    const from = Math.max(event.ts, origin);
    const to = Math.min(endUs, end.ts!);
    if (to <= from) return;
    const sliceStart = (from - origin) / 1000;
    const sliceEnd = (to - origin) / 1000;
    if (sliceEnd <= firstFrameStart || sliceStart >= lastFrameEnd) return;
    const data = event.args?.data;
    slices.push({
      start: sliceStart,
      end: sliceEnd,
      name: event.name ?? "unknown",
      category: classify(event.name ?? "", event.cat ?? ""),
      source: [data?.functionName, data?.url, data?.lineNumber === undefined ? undefined : `line ${data.lineNumber}`]
        .filter(Boolean)
        .join(" "),
    });
  };
  for (const event of events
    .filter(
      (event): event is TraceEvent =>
        isTraceEvent(event) &&
        event.pid === start.pid &&
        event.tid === start.tid &&
        Number.isFinite(event.ts) &&
        (event.ph === "B" || event.ph === "E" || (event.ph === "X" && typeof event.dur === "number")),
    )
    .sort((a, b) => a.ts! - b.ts!)) {
    if (event.ph === "X" && typeof event.dur === "number") append(event, event.ts! + event.dur);
    else if (event.ph === "B") stack.push(event);
    else if (event.ph === "E") {
      const begin = stack.pop();
      if (begin) append(begin, event.ts!);
    }
  }
  const slowFrames = gaps.map((gap): SlowFrameInsight => {
    const from = gap.startTime;
    const to = from + gap.duration;
    return {
      timeMs: from,
      gapMs: gap.duration,
      phases: [
        ...new Set([
          phaseAtTime(sample.phaseMarks, from),
          ...sample.phaseMarks.filter((mark) => mark.time > from && mark.time < to).map((mark) => mark.phase),
        ]),
      ],
      ...attributeFrame(slices, from, to, gap.duration),
    };
  });
  return { status: "available", slowFrames };
}

function attributeFrame(slices: Slice[], from: number, to: number, duration: number) {
  // Stable sort keeps the original trace order for equally long slices, even when clipped by the frame.
  const ranked = slices
    .filter((slice) => slice.start < to && slice.end > from)
    .sort((a, b) => a.end - a.start - (b.end - b.start));
  const boundaries = ranked
    .flatMap((slice, rank) => [
      { time: Math.max(from, slice.start), rank, active: true },
      { time: Math.min(to, slice.end), rank, active: false },
    ])
    .sort((a, b) => a.time - b.time);

  // Leaves hold active ranks. Each parent holds the smaller of its two children,
  // so the root identifies the shortest active slice in a single lookup.
  const tree = new Uint32Array(2 * ranked.length).fill(ranked.length);
  const work = new Map<string, SlowFrameInsight["work"][number]>();
  let accounted = 0;
  let previous = from;
  for (const { time, rank, active } of boundaries) {
    if (time > previous) {
      const deepest = ranked[tree[1]!];
      if (deepest) {
        const key = JSON.stringify([deepest.name, deepest.category, deepest.source]);
        const entry = work.get(key) ?? {
          name: deepest.name,
          category: deepest.category,
          source: deepest.source,
          selfMs: 0,
        };
        entry.selfMs += time - previous;
        accounted += time - previous;
        work.set(key, entry);
      }
      previous = time;
    }

    let node = ranked.length + rank;
    tree[node] = active ? rank : ranked.length;
    while (node > 1) {
      node = Math.floor(node / 2);
      tree[node] = Math.min(tree[2 * node]!, tree[2 * node + 1]!);
    }
  }
  return {
    work: [...work.values()].sort((a, b) => b.selfMs - a.selfMs),
    unaccountedMs: Math.max(0, duration - accounted),
  };
}

function classify(name: string, category: string): string {
  const text = `${name} ${category}`.toLowerCase();
  if (/gc|garbage/.test(text)) return "garbage collection";
  if (/layout|reflow|recalculatestyle|updatestyle/.test(text)) return "style/layout";
  if (/paint|raster|composite/.test(text)) return "paint/composite";
  if (/v8|evaluate|functioncall|function call|eventdispatch|timerfire|fireanimationframe/.test(text))
    return "scripting";
  return "other";
}
