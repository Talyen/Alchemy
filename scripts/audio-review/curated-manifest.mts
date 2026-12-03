import coverage from "../../Docs/design/audio-review/coverage.json" with { type: "json" };
import { actions } from "./actions.mts";
import { families } from "./families.mts";
import type { ReviewManifest } from "./core.mjs";

export const curatedManifest: ReviewManifest = { ...coverage, actions, families };
