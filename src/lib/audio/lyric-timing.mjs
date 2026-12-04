// Contiguous words share a boundary. Explicit pairs preserve rests within a phrase.
/** @param {import("./lyric-timing.mjs").LyricLine} line */
export function decodeLyricLine(line) {
  const compact = Array.isArray(line);
  const [text, times] = compact ? line : [line.text, line.timings];
  if (typeof text !== "string" || !Array.isArray(times)) throw new Error("Invalid lyric row");
  const words = text.trim().split(/\s+/u);
  if (!text.trim() || times.length !== (compact ? words.length + 1 : words.length * 2)) {
    throw new Error(`Lyric word and timestamp counts disagree for "${text}"`);
  }
  const intervals = words.map((word, index) => {
    const offset = compact ? index : index * 2;
    const start = times[offset];
    const end = times[offset + 1];
    if (
      typeof start !== "number" ||
      !Number.isFinite(start) ||
      typeof end !== "number" ||
      !Number.isFinite(end) ||
      end <= start
    ) {
      throw new Error(`Invalid lyric interval for "${word}"`);
    }
    return { text: word, start, end };
  });
  return { text, words: intervals };
}

/** @param {import("./lyric-timing.mjs").LyricLine} line */
export function expandLyricLine(line) {
  const { text, words } = decodeLyricLine(line);
  return { text, timings: words.flatMap(({ start, end }) => [start, end]) };
}
