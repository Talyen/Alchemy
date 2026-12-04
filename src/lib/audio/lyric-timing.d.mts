export interface LyricWord {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

export type LyricLine = Array<string | number[]> | { text: string; timings: number[] };
export function decodeLyricLine(line: LyricLine): { text: string; words: LyricWord[] };
export function expandLyricLine(line: LyricLine): { text: string; timings: number[] };
