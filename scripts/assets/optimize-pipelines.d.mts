interface OptimizeOptions {
  check?: boolean;
}

interface OptimizeResult {
  ok: boolean;
  error?: string;
}

type PipelineResult = { key: string } & PromiseSettledResult<OptimizeResult>;

export function runAllOptimizePipelinesSettled(options?: OptimizeOptions): Promise<PipelineResult[]>;
export function runAllOptimizePipelines(options?: OptimizeOptions): Promise<OptimizeResult[]>;
export function optimizationFailures(results: PipelineResult[]): Error[];
