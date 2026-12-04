import { packCatalogs, unpackCatalogs } from "../src/lib/localization/catalog-format.mjs";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import { missingGlyphs, FONT_REQUIREMENTS, requiredFontText } from "./localization/font.mjs";
import fs from "node:fs";
import path from "node:path";
import languages from "../src/lib/localization/locales/languages.json" with { type: "json" };
import promoCopy from "./assets/demo-promo-copy.json" with { type: "json" };
import { digestFile, runtimeDigest, runtimeFile } from "./localization/runtime-asset.mjs";
import { extractMessages } from "./localization/extract.mjs";
import {
  TARGETS,
  ordered,
  sourceHash,
  validateResults,
  validateTranslation,
  validatePluralForms,
  resolveAliases,
  translationPackets,
  editableTranslationPackets,
  validateBatch,
  inspectTranslationPacket,
} from "./localization/catalog.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const directory = path.join(ROOT, "src/lib/localization/locales");
const read = (file) => JSON.parse(fs.readFileSync(path.join(directory, file + ".json"), "utf8"));
const serialize = (value) => JSON.stringify(value, null, 2) + "\n";
const shellQuote = (value) => `'${value.replaceAll("'", "'\\''")}'`;
// One message per line keeps metadata diffs readable without expanding every field.
const serializeRecords = (value) =>
  "{\n" +
  Object.entries(ordered(value))
    .map(([id, entry]) => `  ${JSON.stringify(id)}: ${JSON.stringify(entry)}`)
    .join(",\n") +
  "\n}\n";
const serializeRuntime = (value) =>
  `{
  "version": ${value.version},
  "languages": ${JSON.stringify(value.languages)},
  "messages": ${serializeRecords(value.messages).trimEnd()},
  "aliases": ${serializeRecords(value.aliases).trimEnd()}
}
`;
function writeAtomically(destination, contents) {
  const temporary = `${destination}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, contents, { flag: "wx" });
    fs.renameSync(temporary, destination);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

function reviewedEntries({ messages, glossary, catalogs }) {
  const entries = { en: messages };
  for (const locale of TARGETS) {
    const resolved = resolveAliases(messages, catalogs[locale], glossary[locale], locale);
    entries[locale] = Object.fromEntries(
      Object.entries(resolved).filter(
        ([id, entry]) =>
          Object.hasOwn(messages, id) &&
          entry.reviewed === true &&
          entry.sourceHash === sourceHash(messages[id], glossary[locale], locale),
      ),
    );
  }
  return entries;
}

function displayStrings(catalog) {
  const entries = Object.entries(catalog);
  const strings = Object.fromEntries(entries.map(([id, entry]) => [id, entry.text]));
  for (const [id, entry] of entries)
    for (const [category, text] of Object.entries(entry.forms ?? {})) strings[`${id}_${category}`] = text;
  return strings;
}

function steamExports(messages, locales) {
  const store = {};
  const presence = [];
  for (const [locale, { steam: steamLanguage }] of Object.entries(languages)) {
    store[locale] = {};
    const translated = locales[locale];
    const tokens = [];
    for (const [id, message] of Object.entries(messages)) {
      const value = translated[id] ?? message.text;
      if (id.startsWith("steam.presence."))
        tokens.push(`      ${JSON.stringify("#" + id.slice("steam.presence.".length))} ${JSON.stringify(value)}`);
      if (id.startsWith("steam.store.")) {
        const [, , edition, field] = id.split(".");
        (store[locale][edition] ??= {})[field] = value;
      }
    }
    presence.push(`  "${steamLanguage}"\n  {\n    "tokens"\n    {\n${tokens.join("\n")}\n    }\n  }`);
  }
  return { store: serialize(store), presence: `"lang"\n{\n${presence.join("\n")}\n}\n` };
}
// The standalone Python site uses these catalog names and card descriptions.
// Follow aliases so the website can build with just its own portable resource.
function websiteCatalog({ version, languages, messages, aliases }) {
  const websiteMessages = {};
  const websiteAliases = {};
  function include(id) {
    if (Object.hasOwn(websiteAliases, id) || Object.hasOwn(websiteMessages, id)) return;
    if (Object.hasOwn(aliases, id)) {
      websiteAliases[id] = aliases[id];
      include(aliases[id].id);
    } else websiteMessages[id] = messages[id];
  }
  const websiteField =
    /^catalog\.(?:cardLibrary\.[^.]+\.(?:title|line\d+)|(?:enemyBestiary|companionLibrary|trinketLibrary)\.[^.]+\.title|characters\.[^.]+\.name)$/u;
  for (const id of [...Object.keys(messages), ...Object.keys(aliases)]) if (websiteField.test(id)) include(id);
  return { version, languages, messages: websiteMessages, aliases: websiteAliases };
}

function cacheRuntime(contents) {
  fs.mkdirSync(path.dirname(runtimeFile), { recursive: true });
  if (!fs.existsSync(runtimeFile) || fs.readFileSync(runtimeFile, "utf8") !== contents)
    writeAtomically(runtimeFile, contents);
}

function compileOutputs(context) {
  const entries = reviewedEntries(context);
  const catalogs = Object.fromEntries(
    Object.entries(entries).map(([locale, catalog]) => [locale, displayStrings(catalog)]),
  );
  const { messages } = context;
  const packed = packCatalogs(catalogs, messages);
  const runtime = serializeRuntime(packed);
  const steam = steamExports(messages, catalogs);
  return {
    entries,
    catalogs,
    packed,
    runtime,
    files: {
      [digestFile]: runtimeDigest(runtime) + "\n",
      "Website/game-catalog.json": serializeRuntime(websiteCatalog(packed)),
      "steam/localized-store-copy.json": steam.store,
      "steam/rich-presence.vdf": steam.presence,
    },
  };
}

function reportPacketStatus(packetFile, context, issues) {
  const relativePacket = path.relative(ROOT, packetFile);
  const outsideCheckout =
    relativePacket === ".." || relativePacket.startsWith(`..${path.sep}`) || path.isAbsolute(relativePacket);
  if (!fs.existsSync(packetFile)) {
    const pending = translationPackets(context).reduce(
      (count, packet) => count + Object.keys(packet.messages).length,
      0,
    );
    console.log(
      `No packet at ${packetFile}; ${pending} pending translations. Run npm run i18n:prepare after wording settles.`,
    );
  } else {
    const result = inspectTranslationPacket(JSON.parse(fs.readFileSync(packetFile, "utf8")), context);
    console.log(
      `Packet: ${packetFile}\nStatus: ${result.state}; ${result.pending} pending translations.\n${result.detail}`,
    );
    if (outsideCheckout)
      console.log(
        "Next: copy this packet into the task checkout before preparing or finishing it; preserve the original evidence.",
      );
    else if (result.state === "stale") console.log(`Next: npm run i18n:prepare -- ${shellQuote(packetFile)}`);
    else if (result.state === "incomplete")
      console.log("Next: complete or repair packet results, then review their meaning.");
    else console.log(`Next: review meaning, then npm run i18n:finish -- ${shellQuote(packetFile)} --reviewed`);
  }
  if (issues.length)
    console.log(`English extraction reported ${issues.length} issue(s); run npm run i18n:check for details.`);
}

function savePacket(packetFile, packets, savedPacket) {
  const contents = serialize(packets);
  fs.mkdirSync(path.dirname(packetFile), { recursive: true });
  if (savedPacket !== null && savedPacket !== contents) {
    const backup = `${packetFile}.${Date.now()}.bak`;
    fs.writeFileSync(backup, savedPacket, { flag: "wx" });
    console.log(`Previous packet preserved: ${backup}`);
  }
  writeAtomically(packetFile, contents);
  console.log(
    `${packets.reduce((total, packet) => total + Object.keys(packet.results).length, 0)} pending translations across ${packets.length} locales: ${packetFile}`,
  );
  console.log(
    `Edit only result strings/forms, then review them against the prepared English and glossary. After semantic review run npm run i18n:finish -- ${packetFile} --reviewed`,
  );
}

async function main() {
  const command = process.argv[2];
  if (!["extract", "tasks", "apply", "check", "prepare", "finish", "status", "runtime"].includes(command))
    throw new Error(
      "Usage: localization.mjs prepare [tasks.json]|status [tasks.json]|finish <tasks.json>|extract|tasks|apply <results.json>|check",
    );
  const reviewComplete = process.argv.includes("--reviewed");
  const extra = process.argv.slice(3);
  if (
    extra.some((arg) => arg.startsWith("--") && arg !== "--reviewed") ||
    extra.filter((arg) => !arg.startsWith("--")).length > 1 ||
    (reviewComplete && !["finish", "apply"].includes(command))
  )
    throw new Error("Use prepare [packet.json], or finish <packet.json> --reviewed after semantic review");
  const inputFile = extra.find((arg) => !arg.startsWith("--"));
  if (["finish", "apply"].includes(command) && !inputFile) throw new Error("A translation result file is required");
  if (!["prepare", "finish", "apply", "status"].includes(command) && inputFile)
    throw new Error(`${command} accepts no file argument`);
  const packetFile = path.resolve(inputFile ?? path.join(ROOT, "reports/localization/tasks.json"));
  const savedPacket = command === "prepare" && fs.existsSync(packetFile) ? fs.readFileSync(packetFile, "utf8") : null;
  const drafts = savedPacket === null ? [] : JSON.parse(savedPacket);
  const { messages, issues } = await extractMessages();
  const glossary = read("glossary");
  const catalogs = Object.fromEntries(TARGETS.map((locale) => [locale, read(locale)]));
  const context = { messages, glossary, catalogs };
  if (command === "status") return reportPacketStatus(packetFile, context, issues);
  if (command === "tasks") {
    process.stdout.write(serialize(translationPackets(context)));
    return;
  }
  // Parse drafts and validate the entire batch before replacing any catalog.
  const preparing = command === "prepare";
  const packets = preparing ? editableTranslationPackets(translationPackets(context, drafts)) : null;
  let updated = {};
  if (preparing || command === "extract") {
    for (const locale of TARGETS) {
      updated[locale] = validateResults({
        messages,
        glossary: glossary[locale],
        locale,
        results: {},
        previous: catalogs[locale],
      });
    }
  } else if (command === "apply" || command === "finish") {
    const input = JSON.parse(fs.readFileSync(packetFile, "utf8"));
    updated = validateBatch(input, context, { reviewed: reviewComplete });
  }
  Object.assign(catalogs, updated);
  const outputs = compileOutputs(context);
  if (command === "runtime") {
    cacheRuntime(outputs.runtime);
    return;
  }
  if (command !== "check") {
    cacheRuntime(outputs.runtime);
    for (const [locale, entries] of Object.entries(updated))
      writeAtomically(path.join(directory, locale + ".json"), serializeRecords(entries));
    for (const [file, contents] of Object.entries(outputs.files)) writeAtomically(path.join(ROOT, file), contents);
    if (preparing || command === "extract") console.log(`Extracted ${Object.keys(messages).length} English messages`);
    else console.log(`Applied reviewed translations for ${Object.keys(updated).join(", ") || "no pending locales"}`);
  }
  if (packets) savePacket(packetFile, packets, savedPacket);
  if (command === "finish" || command === "check") {
    checkCatalogs(context, issues, outputs);
    if (command === "check") cacheRuntime(outputs.runtime);
  }
}

function checkCatalogs({ messages, catalogs: translationsByLocale }, issues, { entries, catalogs, packed, files }) {
  const failures = [...issues];
  // These captions are baked into reviewed artwork, so text changes need new art.
  if (!isDeepStrictEqual(Object.keys(promoCopy).sort(), Object.keys(languages).sort()))
    failures.push("Promo artwork languages differ from the shipped registry");
  for (const locale of Object.keys(languages))
    if (promoCopy[locale] !== catalogs[locale]?.["ui.demo-completion-screen.2"])
      failures.push(
        `${locale}: promo artwork copy is stale; regenerate and review its image before updating demo-promo-copy.json`,
      );
  for (const requirement of FONT_REQUIREMENTS) {
    const glyphs = missingGlyphs(
      fs.readFileSync(path.join(ROOT, "public/fonts", requirement.file)),
      requiredFontText(catalogs, languages, requirement),
      requirement.pattern,
    );
    if (glyphs.length) failures.push(`${requirement.locale} font lacks: ${glyphs.join("")}; run npm run i18n:fonts`);
  }
  for (const [file, contents] of Object.entries(files)) {
    if (fs.readFileSync(path.join(ROOT, file), "utf8") !== contents)
      failures.push(`${file} is stale; run npm run i18n:extract`);
  }
  if (!isDeepStrictEqual(unpackCatalogs(packed), catalogs))
    failures.push("Packed runtime catalogs differ from expanded messages");
  for (const [locale, catalog] of Object.entries(entries)) {
    for (const [id, message] of Object.entries(messages)) {
      if (!Object.hasOwn(catalog, id)) {
        failures.push(`${locale}: missing/stale/unreviewed ${id}`);
        continue;
      }
      try {
        validateTranslation(message, catalog[id].text);
        validatePluralForms(message, catalog[id], locale);
      } catch (error) {
        failures.push(`${locale}: ${id}: ${error.message}`);
      }
    }
  }
  for (const [locale, translations] of Object.entries(translationsByLocale)) {
    if (fs.readFileSync(path.join(directory, `${locale}.json`), "utf8") !== serializeRecords(translations))
      failures.push(`${locale}: catalog record formatting differs; run npm run i18n:extract`);
    for (const id of Object.keys(translations))
      if (!Object.hasOwn(messages, id)) failures.push(`${locale}: orphan ${id}`);
      else if (messages[id].aliasOf)
        failures.push(`${locale}: stored derived translation ${id}; run npm run i18n:extract`);
  }
  if (failures.length)
    throw new Error(
      `${failures.length} localization issue(s)\n${failures.slice(0, 12).join("\n")}\nRun npm run i18n:prepare; translate and review its results, then run npm run i18n:finish -- <file>.`,
    );
  console.log(`Localization: ${Object.keys(messages).length} English messages and ${TARGETS.join(", ")} are current`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
