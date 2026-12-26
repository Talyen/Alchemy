import { restrictedGlobalReferences } from "./restricted-global-references.js";

const CLOCK_GLOBALS = ["Date", "performance"];

/** @type {Parameters<import("oxlint/plugins-dev").RuleTester["run"]>[1]} */
export const noGameplayClock = {
  meta: {
    type: "problem",
    docs: {
      description: "Pure gameplay modules must not read wall-clock time; keep clocks at owned seams.",
    },
    schema: [],
    messages: {
      clock: "Pure gameplay code must not use {{name}}. Keep clocks at owned seams.",
    },
  },
  create(context) {
    return restrictedGlobalReferences(context, CLOCK_GLOBALS, (node, name) =>
      context.report({ node, messageId: "clock", data: { name } }),
    );
  },
};
