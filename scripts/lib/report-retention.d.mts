export interface RetentionCandidate {
  path: string;
  logicalBytes: number;
  allocatedFileBytes: number;
  metadataFingerprint: string;
  status: string;
  family: string;
  purpose: string;
  recovery: string;
  action: string;
  expireAfter?: number;
}
export interface RetentionPlan {
  schema: number;
  kind: string;
  generatedAt: string;
  budget: number;
  allocatedFileBytes: number;
  protected: number;
  candidates: RetentionCandidate[];
  expiringCandidates: RetentionCandidate[];
  legacyToolEnvironments: Array<{ path: string; reason: string }>;
  permanentDeletionApproved: boolean;
  note: string;
  incomplete?: string;
  moreCandidates?: boolean;
  overBudget?: boolean;
}
export interface RetentionOptions {
  now?: number;
  budget?: number;
  maxEntries?: number;
  maxExpiring?: number;
  preserveTrailerRuns?: boolean;
}
export const RETENTION_BATCH_LIMIT: number;
export function confirmedExpiringRuns(
  rootDir: string,
  options: RetentionOptions,
  plan?: RetentionPlan,
): RetentionCandidate[];
export function reportRetentionPlan(rootDir: string, options?: RetentionOptions): RetentionPlan;
export function writeRetentionReview(rootDir: string, options?: RetentionOptions): RetentionPlan;
