import type * as Balance from "../../src/lib/balance/index";
import type { RunArtifact } from "./verification/current-run.mjs";

export interface BalanceReportFile {
  directory: string;
  name: string;
  contents: string;
}

export function balanceReportFiles(
  api: Pick<
    typeof Balance,
    "renderBalanceReportHtml" | "renderBalanceReportJson" | "renderBalanceFindingsHtml" | "renderBalanceFindingsJson"
  >,
  model: Balance.BalanceReportModel,
  findings: Balance.BalanceFindingsReport,
  options: Balance.ReportRunOptions,
  findingsDir: string,
  matrixDir?: string,
): Iterable<BalanceReportFile>;

export function writeReportFiles(files: Iterable<BalanceReportFile>): void;

export interface BalanceReportRunResult<T = unknown> {
  files: BalanceReportFile[];
  report: T;
}

export interface BalanceReportRunnerOptions<T = unknown> {
  rootDir: string;
  command: string;
  artifacts: Array<string | RunArtifact>;
  summary: (result: BalanceReportRunResult<T>) => string;
  run: (modules: typeof Balance) => Promise<BalanceReportRunResult<T>> | BalanceReportRunResult<T>;
}

export function runWithBalanceServer<T = unknown>(options: BalanceReportRunnerOptions<T>): Promise<T>;
