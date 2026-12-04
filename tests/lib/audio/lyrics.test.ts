import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { expandLyricLine, type LyricLine } from "@/lib/audio/lyric-timing.mjs";
import { getLyricFrame, getMusicLyrics } from "@/lib/audio/lyrics";
import { MUSIC_CATALOG } from "@/lib/audio/music-catalog";
import { MUSIC_KEYS } from "@/lib/game-constants";

interface RecordingSnapshot {
  audioSha256: string;
  lyricsSha256?: string;
  audioDuration?: number;
  lines: LyricLine[];
}

const bossTracks = Object.entries(MUSIC_CATALOG).filter(([, entry]) => entry.bossId);
it.each(bossTracks)("ties %s lyrics to their recording with positive, ordered word intervals", (key, track) => {
  const snapshot: RecordingSnapshot = JSON.parse(readFileSync(`src/lib/audio/lyrics/${track.bossId}.json`, "utf8"));
  const digest = (file: string) => createHash("sha256").update(readFileSync(file)).digest("hex");
  expect(snapshot.audioSha256).toBe(digest(`public/Music/${track.files[0]}`));
  if (snapshot.lyricsSha256) expect(snapshot.lyricsSha256).toBe(digest(`scripts/lyrics-trial/${track.bossId}.txt`));
  const duration = track.bossId === "blight-treant" ? 360 : snapshot.audioDuration!;
  const lines = getMusicLyrics(key)!;
  expect(lines.length).toBeGreaterThan(0);
  expect(lines).toEqual(
    snapshot.lines
      .map(expandLyricLine)
      .map(({ text, timings }) =>
        text.split(" ").map((word, index) => ({ text: word, start: timings[index * 2], end: timings[index * 2 + 1] })),
      ),
  );
  let end = 0;
  for (const [index, line] of lines.entries()) {
    expect(expandLyricLine(snapshot.lines[index]!).timings).toHaveLength(line.length * 2);
    expect(line.length).toBeGreaterThan(0);
    for (const word of line) {
      expect(word.start).toBeGreaterThanOrEqual(end);
      expect(word.end).toBeGreaterThan(word.start);
      expect(word.end).toBeLessThanOrEqual(duration);
      end = word.end;
    }
  }
});

it("expands shared boundaries and preserves rests between words", () => {
  expect(expandLyricLine(["two words", [1, 2, 4]])).toEqual({ text: "two words", timings: [1, 2, 2, 4] });
  const paused = { text: "two words", timings: [1, 2, 3, 4] };
  expect(expandLyricLine(paused)).toEqual(paused);
  expect(() => expandLyricLine(["two words", [1, 4]])).toThrow();
});

it("keeps the recovered chorus repeats and verse lines instead of dropping whole phrases", () => {
  const iron = getMusicLyrics(MUSIC_KEYS.BOSS_IRON_BEAR)!.map((line) => line.map((word) => word.text).join(" "));
  const frost = getMusicLyrics(MUSIC_KEYS.BOSS_FROSTWARDEN)!.map((line) => line.map((word) => word.text).join(" "));
  const stone = getMusicLyrics(MUSIC_KEYS.BOSS_STONE_TITAN)!.map((line) => line.map((word) => word.text).join(" "));
  const seraphLines = getMusicLyrics(MUSIC_KEYS.BOSS_SERAPH)!.map((line) => line.map((word) => word.text).join(" "));
  expect(iron.filter((line) => line === "Iron, forge, and flame I take")).toHaveLength(4);
  expect(iron.filter((line) => line === "singe through hide.")).toHaveLength(2);
  expect(frost.filter((line) => line === "What freezes you")).toHaveLength(6);
  expect(frost.filter((line) => line === "What burns me")).toHaveLength(6);
  expect(frost.filter((line) => line === "I walk through the long sleep")).toHaveLength(1);
  expect(stone.filter((line) => line === "Will fall the same.")).toHaveLength(4);
  expect(stone.filter((line) => line === "You tread on me.")).toHaveLength(3);
  expect(seraphLines.filter((line) => line === "Prayed with lowered heads.")).toHaveLength(1);
  expect(seraphLines.filter((line) => line === "Stand in the light.")).toHaveLength(2);
});

it("keeps Frostwarden's restored call separate from the following response", () => {
  const lines = getMusicLyrics(MUSIC_KEYS.BOSS_FROSTWARDEN)!;
  function visibleAt(time: number) {
    const frame = getLyricFrame(lines, time)!;
    return lines[frame.line]!.slice(0, frame.visible)
      .map((word) => word.text)
      .join(" ");
  }
  expect(visibleAt(218.5)).toBe("What burns");
  expect(visibleAt(220.5)).toBe("Melts");
});

it("returns no lyrics for non-boss and unknown music keys", () => {
  for (const key of [MUSIC_KEYS.MENU, MUSIC_KEYS.BATTLE, "missing", "constructor", "__proto__"]) {
    expect(getMusicLyrics(key)).toBeUndefined();
  }
});

it("matches phrase and word boundaries across seeks and loops for every boss song", () => {
  for (const key of Object.values(MUSIC_KEYS)) {
    const lines = getMusicLyrics(key);
    if (!lines) continue;
    const reference = (time: number) => {
      const line = lines.findIndex((words) => time >= words[0]!.start && time < words[words.length - 1]!.end);
      if (line < 0) return null;
      const words = lines[line]!;
      return {
        line,
        visible: words.filter((word) => word.start <= time).length,
        active: words.findIndex((word) => time >= word.start && time < word.end),
      };
    };
    const times = lines.flatMap((words) =>
      words.flatMap((word) => [word.start - 0.000001, word.start, word.end - 0.000001, word.end]),
    );
    let previous = null;
    for (const time of [NaN, -1, ...times, ...times.reverse(), Infinity]) {
      const frame = getLyricFrame(lines, time, previous);
      expect(frame).toEqual(reference(time));
      if (
        frame &&
        previous &&
        frame.line === previous.line &&
        frame.visible === previous.visible &&
        frame.active === previous.active
      )
        expect(frame).toBe(previous);
      previous = frame;
    }
  }
});
