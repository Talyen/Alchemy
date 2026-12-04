/** Keep each catalog or manifest entry together on one stable diff line. */
export function serializeRecords(records) {
  const rows = Object.keys(records)
    .sort()
    .map((key) => `  ${JSON.stringify(key)}: ${JSON.stringify(records[key])}`);
  return rows.length ? `{\n${rows.join(",\n")}\n}\n` : "{}\n";
}
