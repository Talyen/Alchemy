#!/usr/bin/env node
// Cross-language presentation contracts; lint policies are exercised by Oxlint fixtures.
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { isMainModule } from "./lib/is-main-module.mjs";

export const ARCHITECTURE_SMOKE_FILES = Object.freeze([
  "src/features/alchemy/meta/screens/menu-screen.tsx",
  "src/features/alchemy/meta/screens/armory/armory-screen-types.ts",
  "src/features/alchemy/run-loop/screens/destination-screen.tsx",
  "src/features/alchemy/run-loop/shop/create-shop-actions.ts",
]);

export function assertArchitectureSmokeFiles(rootDir = process.cwd()) {
  const missing = ARCHITECTURE_SMOKE_FILES.filter((file) => !existsSync(path.join(rootDir, file)));
  if (missing.length > 0) throw new Error(`Architecture smoke fixtures are missing: ${missing.join(", ")}`);
}

function walkFiles(dir, predicate) {
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walkFiles(full, predicate));
    else if (predicate(full)) results.push(full);
  }
  return results;
}

export async function main() {
  assertArchitectureSmokeFiles();
  const rootDir = process.cwd();
  const themeCss = readFileSync(path.join(rootDir, "src/styles/theme.css"), "utf8");
  const uiColors = readFileSync(path.join(rootDir, "src/lib/game-constants/ui-colors.ts"), "utf8");
  const goldHexes = [];
  for (const shade of ["base", "light", "deep", "pale"]) {
    const hex = uiColors.match(new RegExp(shade + ': "(#[a-f0-9]{6})"'))?.[1];
    assert.ok(hex, "UI_GOLD must define " + shade);
    goldHexes.push([shade, hex]);
    assert.ok(themeCss.includes("--color-gold-" + shade + ": " + hex + ";"), "CSS gold must match UI_GOLD." + shade);
  }
  assert.ok(themeCss.includes("--color-primary: var(--color-gold-base)"), "Primary must use the shared gold");
  const cssFadeMatch = themeCss.match(/--motion-fade-duration:\s*(\d+)ms/);
  assert.ok(cssFadeMatch, "theme.css must define --motion-fade-duration");
  const cssFadeMs = Number(cssFadeMatch[1]);
  const uiMotion = readFileSync(path.join(rootDir, "src/lib/game-constants/ui-motion.ts"), "utf8");
  const jsFadeMatch = uiMotion.match(/MOTION_FADE_MS[^=]*=\s*(\d+)/);
  assert.ok(jsFadeMatch, "ui-motion.ts must define MOTION_FADE_MS");
  assert.equal(Number(jsFadeMatch[1]), cssFadeMs, "MOTION_FADE_MS must equal --motion-fade-duration");
  const componentsCss = readFileSync(path.join(rootDir, "src/styles/components.css"), "utf8");
  assert.ok(
    componentsCss.includes("var(--motion-fade-duration)"),
    "components.css hover-popup-panel must use var(--motion-fade-duration)",
  );
  const tooltipFadeMatch = uiMotion.match(/TOOLTIP_FADE_MS[^=]*=\s*(\d+)/);
  const cssTooltipExitMatch = themeCss.match(/--tooltip-exit-duration:\s*(\d+)ms/);
  assert.ok(tooltipFadeMatch, "ui-motion.ts must define TOOLTIP_FADE_MS");
  assert.ok(cssTooltipExitMatch, "theme.css must define --tooltip-exit-duration");
  assert.equal(
    Number(tooltipFadeMatch[1]),
    Number(cssTooltipExitMatch[1]),
    "TOOLTIP_FADE_MS must equal --tooltip-exit-duration",
  );
  assert.ok(
    !uiMotion.includes("TOOLTIP_FADE_OUT_MS"),
    "TOOLTIP_FADE_OUT_MS alias must stay removed; use TOOLTIP_FADE_MS directly",
  );
  const startupHtml = readFileSync(path.join(rootDir, "index.html"), "utf8");
  const minimumLoadMs = uiMotion.match(/INITIAL_LOAD_MIN_DURATION_MS[^=]*=\s*(\d+)/);
  assert.ok(minimumLoadMs, "ui-motion.ts must define INITIAL_LOAD_MIN_DURATION_MS");
  for (const animation of ["loadingLogoReveal", "loadingLogoCounter"]) {
    const duration = startupHtml.match(new RegExp(animation + "\\s+(\\d+)ms"));
    assert.ok(duration, "index.html must define " + animation + " duration");
    assert.equal(Number(duration[1]), Number(minimumLoadMs[1]), "Startup fill must match the minimum load duration");
  }
  assert.ok(!uiMotion.includes("PAGE_EXIT_MS"), "PAGE_EXIT_MS alias must stay removed; use MOTION_FADE_MS directly");

  // Battle timing parity with keyframes.css and theme.css
  const battleTiming = readFileSync(path.join(rootDir, "src/lib/game-constants/battle-timing.ts"), "utf8");
  const keyframesCss = readFileSync(path.join(rootDir, "src/styles/keyframes.css"), "utf8");
  const attackLungeMs = Number(battleTiming.match(/ATTACK_LUNGE_DURATION_MS\s*=\s*(\d+)/)?.[1]);
  const attackApexFactor = Number(
    battleTiming.match(/ATTACK_SWING_APEX_MS\s*=\s*ATTACK_LUNGE_DURATION_MS\s*\*\s*([\d.]+)/)?.[1],
  );
  const castBraceMs = Number(battleTiming.match(/CAST_BRACE_DURATION_MS\s*=\s*(\d+)/)?.[1]);
  const castApexFactor = Number(
    battleTiming.match(/CAST_BRACE_APEX_MS\s*=\s*CAST_BRACE_DURATION_MS\s*\*\s*([\d.]+)/)?.[1],
  );
  assert.ok(
    attackLungeMs > 0 && attackApexFactor > 0,
    "battle-timing.ts must define ATTACK_LUNGE_DURATION_MS and apex",
  );
  assert.ok(castBraceMs > 0 && castApexFactor > 0, "battle-timing.ts must define CAST_BRACE_DURATION_MS and apex");
  assert.ok(
    themeCss.includes(`--animate-attack-lunge: combatant-attack-lunge var(--attack-lunge-ms, ${attackLungeMs}ms)`),
    "theme.css --animate-attack-lunge fallback must match ATTACK_LUNGE_DURATION_MS",
  );
  assert.ok(
    themeCss.includes(`--animate-cast-brace: combatant-cast-brace var(--cast-brace-ms, ${castBraceMs}ms)`),
    "theme.css --animate-cast-brace fallback must match CAST_BRACE_DURATION_MS",
  );
  const attackApexMs = Math.round(attackLungeMs * attackApexFactor);
  const shakeDelayMs = Number(themeCss.match(/--animate-shake:\s*shake\s+\d+ms\s+\S+\s+(\d+)ms/)?.[1]);
  assert.equal(shakeDelayMs, attackApexMs, "theme.css --animate-shake delay must equal ATTACK_SWING_APEX_MS");
  const lungeBlock = keyframesCss.match(/@keyframes combatant-attack-lunge\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.ok(
    lungeBlock.includes(`${Math.round(attackApexFactor * 100)}%`),
    "keyframes.css combatant-attack-lunge peak must match ATTACK_SWING_APEX_MS fraction",
  );
  const braceBlock = keyframesCss.match(/@keyframes combatant-cast-brace\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  assert.ok(
    braceBlock.includes(`${Math.round(castApexFactor * 100)}%`),
    "keyframes.css combatant-cast-brace peak must match CAST_BRACE_APEX_MS fraction",
  );

  // No catch-all shared/ui barrel
  for (const ext of ["ts", "tsx"]) {
    assert.ok(
      !existsSync(path.join(rootDir, `src/features/alchemy/shared/ui/index.${ext}`)),
      `shared/ui/index.${ext} must not exist; import shared UI from its owning module`,
    );
  }

  // Opaque fills on secondary/ghost Button and ChromeIconButton
  const buttonTsx = readFileSync(path.join(rootDir, "src/components/ui/button.tsx"), "utf8");
  for (const [label, pattern] of [
    ["BUTTON_HOVER_SECONDARY", /BUTTON_HOVER_SECONDARY\s*=\s*"([^"]+)"/],
    ["BUTTON_PRESS_SECONDARY", /BUTTON_PRESS_SECONDARY\s*=\s*"([^"]+)"/],
    ["outline variant", /\boutline:\s*cn\(([\s\S]*?)\)/],
    ["ghost variant", /\bghost:\s*cn\(([\s\S]*?)\)/],
  ]) {
    const snippet = buttonTsx.match(pattern)?.[1];
    assert.ok(snippet, `button.tsx must define ${label}`);
    assert.ok(
      !/\bbg-[\w-]+\/\d+/.test(snippet),
      `button.tsx ${label} must use fully opaque fills (no bg-<token>/<alpha>)`,
    );
  }
  const chromeIconButton = readFileSync(
    path.join(rootDir, "src/features/alchemy/shared/ui/chrome-icon-button.tsx"),
    "utf8",
  );
  assert.ok(
    !/\bbg-[\w-]+\/\d+/.test(chromeIconButton),
    "ChromeIconButton must use fully opaque fills (no bg-<token>/<alpha>)",
  );

  // Cross-file presentation invariants across src/
  const srcFiles = walkFiles(path.join(rootDir, "src"), (file) => /\.(?:ts|tsx|css)$/.test(file));
  for (const file of srcFiles) {
    const rel = path.relative(rootDir, file).replaceAll("\\", "/");
    const source = readFileSync(file, "utf8");
    if (rel !== "src/styles/theme.css" && rel !== "src/lib/game-constants/ui-colors.ts") {
      for (const [shade, hex] of goldHexes) {
        assert.ok(
          !new RegExp(hex, "i").test(source),
          `${rel} hardcodes UI_GOLD.${shade} (${hex}); use var(--color-gold-${shade}) or gold-${shade} utility`,
        );
      }
    }
    if (rel !== "src/features/alchemy/meta/screens/options/error-log-viewer.tsx") {
      assert.ok(
        !/\bhyphens-auto\b|hyphens\s*:\s*auto|\bbreak-all\b|word-break\s*:\s*break-all/.test(source),
        `${rel} uses discretionary hyphenation or break-all outside the Error Log viewer`,
      );
    }
    if ((rel.startsWith("src/features/") || rel.startsWith("src/components/")) && /\.(?:ts|tsx)$/.test(rel)) {
      assert.ok(
        !/\bmin-h-(?:screen|dvh|svh|lvh|\[100(?:d|s|l)?vh\])/.test(source),
        `${rel} uses a viewport-height minimum (min-h-screen/dvh); avoid adding empty space to ordinary pages`,
      );
    }
  }

  const constantsDir = path.join(rootDir, "src/lib/game-constants");
  const constantsIndex = readFileSync(path.join(constantsDir, "index.ts"), "utf8");
  const seenExports = new Map();
  for (const file of readdirSync(constantsDir).filter((name) => name.endsWith(".ts") && name !== "index.ts")) {
    const stem = file.replace(/\.ts$/, "");
    assert.ok(constantsIndex.includes(`"./${stem}"`), `src/lib/game-constants/index.ts must re-export ./${stem}`);
    const source = readFileSync(path.join(constantsDir, file), "utf8");
    for (const match of source.matchAll(/export\s+(?:const|function|class|enum|interface|type)\s+([A-Za-z0-9_]+)/g)) {
      const name = match[1];
      assert.ok(
        !seenExports.has(name),
        `game-constants export collision: ${name} defined in both ${seenExports.get(name)} and ${file}`,
      );
      seenExports.set(name, file);
    }
  }

  console.log("Architecture presentation contracts clean.");
}

if (isMainModule(import.meta.url)) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
