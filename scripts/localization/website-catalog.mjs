import { serializeRecords } from "../lib/json-records.mjs";
import selection from "./website-selection.json" with { type: "json" };

export function websiteCatalog({ languages, messages, aliases }) {
  const ids = [...Object.keys(messages), ...Object.keys(aliases)];

  function translations(id) {
    const alias = aliases[id];
    const row = messages[alias?.id ?? id];
    if (!row) throw new Error(`Missing website translation: ${id}`);
    // Keep semantic tags so the site can style the same keywords in every language.
    if (!alias?.values) return row;
    return row.map(
      (text) =>
        text?.replace(/\{\{\s*(\w+)\s*\}\}/gu, (slot, key) =>
          Object.hasOwn(alias.values, key) ? alias.values[key] : slot,
        ) ?? null,
    );
  }

  function catalogIds(group, field) {
    const keys = [];
    for (const id of ids) {
      const [root, category, key, property, nested] = id.split(".");
      if (root === "catalog" && category === group && property === field && nested === undefined) keys.push(key);
    }
    return keys;
  }
  const names = (keys, messageId) => Object.fromEntries(keys.map((key) => [key, translations(messageId(key))]));
  const cards = Object.fromEntries(
    selection.cards.map((card) => {
      const prefix = `catalog.cardLibrary.${card}`;
      const linePrefix = prefix + ".line";
      const lines = ids
        .filter((id) => id.startsWith(linePrefix) && /^\d+$/u.test(id.slice(linePrefix.length)))
        .sort((a, b) => Number(a.slice(linePrefix.length)) - Number(b.slice(linePrefix.length)));
      if (!lines.length) throw new Error(`Missing website card effects: ${card}`);
      return [card, { title: translations(prefix + ".title"), lines: lines.map(translations) }];
    }),
  );

  const heroes = names(catalogIds("characters", "name"), (id) => `catalog.characters.${id}.name`);
  const companions = names(
    catalogIds("companionLibrary", "title"),
    (id) => `catalog.cardLibrary.${id}-companion.title`,
  );
  const enemies = names(
    selection.soundtrack.map(([boss]) => boss),
    (id) => `catalog.enemyBestiary.${id}.title`,
  );
  const counts = {
    cards: catalogIds("cardLibrary", "title").length,
    trinkets: catalogIds("trinketLibrary", "title").length,
  };
  return `{
  "languages": ${JSON.stringify(languages)},
  "counts": ${JSON.stringify(counts)},
  "heroes": ${serializeRecords(heroes).trimEnd()},
  "companions": ${serializeRecords(companions).trimEnd()},
  "enemies": ${serializeRecords(enemies).trimEnd()},
  "cards": ${serializeRecords(cards).trimEnd()}
}\n`;
}
