import {
  ANOMALY_FINDING_THRESHOLDS,
  EQUITY_SPREAD,
  FINDING_BUCKET_LABELS,
  FINDING_BUCKET_ORDER,
  LENGTH_BAND_BY_TYPE,
  MATERIAL_TIMEOUT_RATE,
  WIN_RATE_BAND_BY_TYPE,
  type BalanceFinding,
  type BalanceFindingsReport,
  type FindingBucket,
  type FindingMetric,
} from "./findings-types";
import { escapeHtml, formatPercent, renderReportPage, stringifyReportJson } from "./report-layout";
import type { BalanceReportModel } from "./report-model";
import type { ReportRunOptions } from "./report-options";

export function formatFindingObserved(metric: FindingMetric, value: number): string {
  if (metric === "averageTurns") return value.toFixed(1);
  if (metric === "anomaly") return String(Math.round(value));
  return formatPercent(value);
}

function severityClass(severity: BalanceFinding["severity"]): string {
  if (severity === "critical") return "neg";
  if (severity === "serious") return "warn";
  return "noisy";
}

function bucketSummary(findings: BalanceFindingsReport): string {
  return FINDING_BUCKET_ORDER.map((bucket) => {
    const shown = findings.shownByBucket[bucket];
    const omitted = findings.omittedByBucket[bucket];
    if (shown === 0 && omitted === 0) return "";
    return `<span class="chip">${escapeHtml(FINDING_BUCKET_LABELS[bucket])}: ${shown} shown${omitted > 0 ? `, ${omitted} omitted` : ""}</span>`;
  })
    .filter(Boolean)
    .join(" ");
}

function findingRow(finding: BalanceFinding): string {
  const hint = finding.causeHint ? `<div class="hint">${escapeHtml(finding.causeHint)}</div>` : "";
  const cluster =
    finding.clusterSize && finding.clusterSize > 1
      ? `<div class="hint">${finding.clusterSize} class matchups collapsed to the worst.</div>`
      : "";
  return `<tr>
<td class="${severityClass(finding.severity)}">${escapeHtml(finding.severity)}</td>
<td>${escapeHtml(finding.scope)}</td>
<td>${escapeHtml(finding.title)}</td>
<td>${escapeHtml(finding.tier)}</td>
<td>${escapeHtml(formatFindingObserved(finding.metric, finding.observed))}</td>
<td>${escapeHtml(finding.band)}</td>
<td>${escapeHtml(finding.worstScenario)}${hint}${cluster}</td>
<td>${escapeHtml(finding.recommendation)}</td>
</tr>`;
}

function bucketSection(bucket: FindingBucket, rows: readonly BalanceFinding[]): string {
  if (rows.length === 0) return "";
  return `<h2>${escapeHtml(FINDING_BUCKET_LABELS[bucket])}</h2>
<div class="scroll"><table><thead><tr>
<th>Severity</th><th>Scope</th><th>Subject</th><th>Tier</th><th>Observed</th><th>Band</th><th>Scenario</th><th>What to discuss</th>
</tr></thead><tbody>
${rows.map(findingRow).join("\n")}
</tbody></table></div>`;
}

export function renderBalanceFindingsHtml(
  findings: BalanceFindingsReport,
  model: BalanceReportModel,
  fullMatrixHref = "balance-full/matrix.html",
): string {
  const { meta } = model;
  const byBucket = Object.fromEntries(FINDING_BUCKET_ORDER.map((bucket) => [bucket, [] as BalanceFinding[]])) as Record<
    FindingBucket,
    BalanceFinding[]
  >;
  for (const finding of findings.findings) {
    byBucket[finding.bucket].push(finding);
  }
  const sections = FINDING_BUCKET_ORDER.map((bucket) => bucketSection(bucket, byBucket[bucket])).join("\n");
  const empty = findings.findings.length === 0 ? '<p class="meta">No findings vs target bands.</p>' : "";
  const quickNotice =
    meta.samplingMode === "quick"
      ? '<p class="meta">Quick sampling is exploratory. Confirm small-cell findings with the full sweep before tuning.</p>'
      : "";

  return renderReportPage({
    title: "Balance Findings",
    extraStyle: "h2 { font-size: 1.05rem; }",
    bodyStyle: "max-width: 72rem; margin: 0 auto;",
    body: `<h1>Balance Findings</h1>
<p class="meta">mode=${escapeHtml(meta.samplingMode ?? "custom")} | policy=${escapeHtml(meta.policy)} | loadout=${escapeHtml(meta.loadoutMode)} | iterations=${meta.iterations} | ${findings.findings.length} of ${findings.totalBeforeCap} after grouping (cap ${findings.cap}, omitted ${findings.omitted})</p>
${quickNotice}
<p class="meta">Matchups collapse to the worst class per enemy / tier / metric / bucket. The cap then round-robins issue types so stalls, 0/100, length, equity, and anomalies are not crowded out by one boss-WR cluster. Recommendations are discussion prompts — do not apply tunings until reviewed.</p>
<p class="meta">${bucketSummary(findings)}</p>
<p class="meta"><a href="${escapeHtml(fullMatrixHref)}">Open full matrix</a></p>

<h2>Target bands</h2>
<p class="meta">Never 0% or 100%. Early / Mid / Late: Normal ${(WIN_RATE_BAND_BY_TYPE.normal.min * 100).toFixed(0)}–${(WIN_RATE_BAND_BY_TYPE.normal.max * 100).toFixed(0)}%, Elite ${(WIN_RATE_BAND_BY_TYPE.elite.min * 100).toFixed(0)}–${(WIN_RATE_BAND_BY_TYPE.elite.max * 100).toFixed(0)}%, Boss ${(WIN_RATE_BAND_BY_TYPE.boss.min * 100).toFixed(0)}–${(WIN_RATE_BAND_BY_TYPE.boss.max * 100).toFixed(0)}%. Length: Normal ${LENGTH_BAND_BY_TYPE.normal.min}–${LENGTH_BAND_BY_TYPE.normal.max} / Elite ${LENGTH_BAND_BY_TYPE.elite.min}–${LENGTH_BAND_BY_TYPE.elite.max} / Boss ${LENGTH_BAND_BY_TYPE.boss.min}–${LENGTH_BAND_BY_TYPE.boss.max} turns. Equity ${EQUITY_SPREAD * 100}pp. Timeouts ≥${(MATERIAL_TIMEOUT_RATE * 100).toFixed(0)}% are stalls. Anomalies Early ${ANOMALY_FINDING_THRESHOLDS.early} / Mid ${ANOMALY_FINDING_THRESHOLDS.mid} / Late ${ANOMALY_FINDING_THRESHOLDS.late}.</p>
${empty}
${sections}`,
  });
}

export function renderBalanceFindingsJson(
  findings: BalanceFindingsReport,
  model: BalanceReportModel,
  options: ReportRunOptions,
  matrixPath = "balance-full/matrix.json",
): string {
  return stringifyReportJson({
    agentNotice:
      options.mode === "quick"
        ? "Quick sampling is exploratory. Confirm small-cell findings with balance:sim:full before tuning. The full matrix is drill-down only."
        : `Use ${matrixPath} for the full matrix behind these findings.`,
    meta: model.meta,
    options,
    bands: {
      lengthByType: LENGTH_BAND_BY_TYPE,
      winRateByType: WIN_RATE_BAND_BY_TYPE,
      equitySpread: EQUITY_SPREAD,
      materialTimeoutRate: MATERIAL_TIMEOUT_RATE,
      anomalyThresholds: ANOMALY_FINDING_THRESHOLDS,
      cap: findings.cap,
    },
    selection: {
      method: "collapse matchups to worst class per enemy/tier/metric/bucket, then round-robin buckets",
      omitted: findings.omitted,
      totalBeforeCap: findings.totalBeforeCap,
      shownByBucket: findings.shownByBucket,
      omittedByBucket: findings.omittedByBucket,
    },
    findings: findings.findings,
  });
}
