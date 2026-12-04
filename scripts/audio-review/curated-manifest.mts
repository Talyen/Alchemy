import { indexAssignments } from "./assignments.mts";
import coverage from "../../Docs/design/audio-review/coverage.json" with { type: "json" };
import { actions } from "./actions.mts";
import { sequences } from "./sequences.mts";
import { families } from "./families.mts";
import type { ReviewManifest } from "./core.mjs";

const { familiesByContentType, ...metadata } = coverage;
const companions = indexAssignments(familiesByContentType.companions);
const summoningCards = Object.fromEntries(
  Object.entries(companions).map(([id, family]) => [`${id}-companion`, family]),
);
export const curatedManifest: ReviewManifest = {
  ...metadata,
  schemaVersion: 1,
  assignments: {
    cards: { ...summoningCards, ...indexAssignments(familiesByContentType.cards) },
    companions,
  },
  sequences,
  actions,
  families,
};
