import { verifyDesktopPackage } from "./lib/release/release-checks.mjs";
import { parseKnownFlags } from "./lib/cli-args.mjs";
import { defineScript, UsageError } from "./lib/script-run.mjs";

function parseArgs(argv = process.argv.slice(2)) {
  const { flags, rest } = parseKnownFlags(argv, { help: { short: "h" } });
  if (rest.length) throw new UsageError(`Unexpected package verification arguments: ${rest.join(", ")}`);
  return flags;
}

function main(flags) {
  if (flags.has("help")) {
    console.log(
      "Usage: node scripts/verify-desktop-package.mjs\nVerify the unpacked package for the selected edition. Set DESKTOP_TARGET to win, linux, or mac to select a platform.",
    );
    return;
  }
  return verifyDesktopPackage();
}

defineScript(import.meta.url, main, {
  preflight: parseArgs,
  artifacts: !process.argv.includes("--help") && !process.argv.includes("-h"),
});

export { verifyDesktopPackage };
