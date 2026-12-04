type PlaythroughOptions = Record<string, string | undefined>;

export function parsePlaythroughArgs(args?: string[]): PlaythroughOptions;
export function runPlaythrough(options?: PlaythroughOptions): Promise<void>;
