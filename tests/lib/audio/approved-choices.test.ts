import { indexAssignments } from "../../../scripts/audio-review/assignments.mts";
import { expect, it } from "vitest";
import ledger from "../../../Docs/design/audio-review/approved-choices.json";
import {
  cardSounds,
  battleEventSounds,
  uiSounds,
  stingerSounds,
  screenAmbienceSounds,
} from "@/lib/audio/sound-registry";

const tables: Record<string, Record<string, string | null>> = {
  battleEventSounds,
  uiSounds,
  stingerSounds,
  screenAmbienceSounds,
};
const bindings: Record<string, string> = ledger.bindings;
const existingRecordings: Record<string, string> = ledger.existingRecordings;
function selectedFile(choice: string) {
  if (Object.hasOwn(existingRecordings, choice)) return existingRecordings[choice];
  const masters = ledger.assets.filter((asset) => asset.assetId === choice);
  expect(masters, choice).toHaveLength(1);
  return masters[0]!.target;
}

const baseline = indexAssignments(ledger.baselineByRecording);
const revisions = new Map(ledger.runtimeRevisions.flatMap(({ mappings }) => Object.entries(mappings)));

function installedFiles(id: string) {
  if (id.startsWith("card:")) return cardSounds[id.slice(5)] ?? [];
  if (id.startsWith("companion:")) return cardSounds[id.slice(10) + "-companion"] ?? [];
  const binding = bindings[id];
  if (!binding) return [];
  const [table, key] = binding.split(".");
  expect(tables[table!], id).toHaveProperty(key!);
  const file = tables[table!]![key!];
  return file ? [file] : [];
}

it("installs the approved recordings and explicit silences, including subsequent revisions", () => {
  const seen = new Set<string>();
  for (const [choice, group] of Object.entries(ledger.choices)) {
    for (const id of Object.keys(group)) {
      expect(seen.has(id), id).toBe(false);
      seen.add(id);
      const original = choice === "current" ? baseline[id] : choice === "silence" ? null : selectedFile(choice);
      if (!id.startsWith("card:") && !id.startsWith("companion:") && !bindings[id]) {
        expect(["current", "silence"], id).toContain(choice);
        expect(original, id).toBeFalsy();
      }
      const file = revisions.has(id) ? revisions.get(id) : original;
      expect(installedFiles(id), id).toEqual(file ? [file] : []);
    }
  }
  for (const id of [...Object.keys(baseline), ...ledger.registeredUnused, ...revisions.keys()])
    expect(seen.has(id), id).toBe(true);
  expect(screenAmbienceSounds.mystery).toBe(screenAmbienceSounds["labyrinth-map"]);
});
