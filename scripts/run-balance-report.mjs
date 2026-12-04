import { resolve } from "node:path";
import { defineScript } from "./lib/script-run.mjs";
import { balanceReportFiles, runWithBalanceServer } from "./lib/balance-report-runner.mjs";

const rootDir = resolve(import.meta.dirname, "..");

export async function runBalanceReport(env = process.env) {
  return runWithBalanceServer({
    rootDir,
    command: env.ALCHEMY_BALANCE_MODE === "full" ? "npm run balance:sim:full" : "npm run balance:sim",
    artifacts: [
      { path: "reports/balance-findings.html", role: "primary" },
      { path: "reports/balance-findings.json", role: "secondary" },
    ],
    summary: ({ report: { model, findings } }) =>
      `Balance ${model.meta.samplingMode} report: ${findings.findings.length}/${findings.totalBeforeCap} findings shown (${findings.omitted} omitted). Findings written to reports/balance-findings.html.`,
    run: (api) => {
      const options = api.parseBalanceReportOptions(env);
      const model = api.buildBalanceReport(options);
      const findings = api.evaluateBalanceFindings(model, options);
      const reportDir = resolve(rootDir, "reports");
      return {
        report: { model, findings },
        files: [...balanceReportFiles(api, model, findings, options, reportDir, resolve(reportDir, "balance-full"))],
      };
    },
  });
}

defineScript(import.meta.url, () => runBalanceReport(), { artifacts: true });
