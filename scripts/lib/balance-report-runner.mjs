import { mkdirSync, writeFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import { writeCurrentRun } from "./verification/current-run.mjs";
import { withReportServer } from "./vite-report-server.mjs";

function reportLink(fromDir, toDir, filename) {
  return relative(fromDir, resolve(toDir, filename)).split(sep).join("/");
}

// Ordinary runs keep the matrix in a subdirectory. Checkpoints keep all four files together.
export function* balanceReportFiles(api, model, findings, options, findingsDir, matrixDir = findingsDir) {
  yield {
    directory: matrixDir,
    name: "matrix.html",
    contents: api.renderBalanceReportHtml(model, options, reportLink(matrixDir, findingsDir, "balance-findings.html")),
  };
  yield {
    directory: matrixDir,
    name: "matrix.json",
    contents: api.renderBalanceReportJson(model, options, reportLink(matrixDir, findingsDir, "balance-findings.json")),
  };
  yield {
    directory: findingsDir,
    name: "balance-findings.html",
    contents: api.renderBalanceFindingsHtml(findings, model, reportLink(findingsDir, matrixDir, "matrix.html")),
  };
  yield {
    directory: findingsDir,
    name: "balance-findings.json",
    contents: api.renderBalanceFindingsJson(
      findings,
      model,
      options,
      reportLink(findingsDir, matrixDir, "matrix.json"),
    ),
  };
}

export function writeReportFiles(files) {
  for (const { directory, name, contents } of files) {
    mkdirSync(directory, { recursive: true });
    writeFileSync(resolve(directory, name), contents, "utf8");
  }
}

export async function runWithBalanceServer({ rootDir, command, artifacts, summary, run }) {
  return withReportServer(async (server) => {
    const modules = await server.ssrLoadModule("/src/lib/balance/index.ts");
    const result = await run(modules);
    writeReportFiles(result.files);
    const message = summary(result);
    console.info(message);
    writeCurrentRun({ rootDir, status: "passed", command, artifacts, summary: message });
    return result.report;
  });
}
