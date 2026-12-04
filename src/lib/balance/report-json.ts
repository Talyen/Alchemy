import { LENGTH_BAND_BY_TYPE, MATERIAL_TIMEOUT_RATE, WIN_RATE_BAND_BY_TYPE } from "./findings-types";
import { stringifyReportJson } from "./report-layout";
import { reportMethodologyLines } from "./report-methodology";
import type { BalanceReportModel } from "./report-model";
import type { ReportRunOptions } from "./report-options";

export function renderBalanceReportJson(
  model: BalanceReportModel,
  options: ReportRunOptions,
  findingsPath = "../balance-findings.json",
): string {
  return stringifyReportJson({
    agentNotice: `See ${findingsPath} for the findings summary. Use this matrix for drill-down.`,
    methodology: reportMethodologyLines(options),
    targets: {
      appliesTo: ["early", "mid", "late"],
      winRateByType: WIN_RATE_BAND_BY_TYPE,
      lengthByType: LENGTH_BAND_BY_TYPE,
      timeoutRateExclusiveMaximum: MATERIAL_TIMEOUT_RATE,
    },
    ...model,
  });
}
