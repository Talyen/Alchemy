import { resumeInjectedRun } from "../e2e/navigation";
import { expectUnfocused } from "../e2e/focus-input";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { expect, test, type ElectronApplication, type Page, type TestInfo } from "@playwright/test";
import { launchElectronApp, getElectronMainWindow, ELECTRON_TEST_BACKGROUND } from "./electron-helpers";
import {
  makeCard,
  makeGoblinBattleState,
  injectActiveBattle,
  injectSaveState,
  failOnRuntimeErrors,
} from "../browser-helpers";
import { savedActivityFixture, savedActivityData } from "../fixtures/run-activity";
import { BattlePage } from "../pages/battle-page";
import { controllerInput } from "../e2e/controller-input";
import { bodyGear, openArmory, selectArmorySlot, gearItemLocator, equipmentSlotLocator } from "../e2e/armory";
import { captureFailureContext } from "../e2e/startup-diagnostics";
import { ensureRunId } from "../../scripts/lib/verification/current-run.mjs";
import {
  buildFailureDiagnostic,
  writeFailureDiagnostic,
} from "../../scripts/lib/verification/playwright-diagnostics.mjs";
import type { SaveData } from "@/features/alchemy/shared/storage";

async function desktopJourney(
  info: TestInfo,
  run: (page: Page, app: ElectronApplication, errors: string[]) => Promise<void>,
) {
  const app = await launchElectronApp({ packagedRenderer: true });
  let page: Page | undefined;
  let errors: string[] = [];
  const startedAt = Date.now();
  try {
    page = await getElectronMainWindow(app);
    errors = failOnRuntimeErrors(page);
    await run(page, app, errors);
    expect(errors).toEqual([]);
  } catch (error) {
    if (!page) throw error;
    const logs = [...errors];
    const context = await captureFailureContext(page, (message) => logs.push(message));
    writeFailureDiagnostic(
      process.cwd(),
      buildFailureDiagnostic({
        runId: ensureRunId("electron-interaction"),
        rootDir: process.cwd(),
        title: info.titlePath.slice(1).join(" > "),
        file: info.file,
        line: info.line,
        project: "electron",
        status: "failed",
        duration: Date.now() - startedAt,
        url: page.url(),
        errorMessage: String(error),
        logs,
        ...context,
      }),
    );
    throw error;
  } finally {
    await app.close();
  }
}
function readSave(profile: string): SaveData | null {
  for (const filename of ["save-recovery.json", "save.json"]) {
    const file = path.join(profile, filename);
    if (fs.existsSync(file) && fs.statSync(file).isFile()) return JSON.parse(fs.readFileSync(file, "utf8"));
  }
  return null;
}
async function seedDrawBattle(page: Page, count = 1) {
  const drawing = Array.from({ length: count }, () =>
    makeCard({ id: "slash", cost: 1, effects: [{ kind: "draw-cards", amount: 1 }] }),
  );
  const deck = Array.from({ length: 6 }, () =>
    makeCard({ id: "block", cost: 1, effects: [{ kind: "block", amount: 2 }] }),
  );
  const state = makeGoblinBattleState({ hand: drawing, deck, mana: count });
  state.currentEnemy = { ...state.currentEnemy, abilityIds: ["slash", "sunder", "burning-blade"] };
  await injectActiveBattle(page, state, { runDeck: [...drawing, ...deck] });
  return new BattlePage(page);
}

async function lastManaJourney(info: TestInfo, reducedMotion: boolean) {
  await desktopJourney(info, async (page, app) => {
    await page.emulateMedia({ reducedMotion: reducedMotion ? "reduce" : "no-preference" });
    const battle = await seedDrawBattle(page);
    await battle.playFirstCard();
    await expect.poll(() => battle.mana()).toBe(0);
    await expect(page.getByTestId("draw-pile").getByRole("button")).toHaveAttribute("aria-disabled", "false");
    const enemy = page.getByTestId("battle-enemy-art-panel");
    await enemy.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectUnfocused(page);
    await controllerInput(page).activate(page.getByTestId("draw-pile").getByRole("button"));
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expectUnfocused(page);
    const health = await battle.playerHealth();
    await controllerInput(page).activate(battle.endTurnBtn);
    await expect.poll(() => battle.playerHealth()).toBeLessThan(health);
    await expect(battle.hand.first()).toBeVisible();
    await expect(battle.endTurnBtn).toBeEnabled();
    const profile = await app.evaluate(({ app: host }) => host.getPath("userData"));
    await expect.poll(() => savedActivityData(readSave(profile)?.activeRun, "battle")?.battleState.turn).toBe(3);
  });
}

test(
  "native overlay pause crosses IPC and leaves battle input usable after dismissal",
  { tag: "@interaction-canary" },
  async ({}, info) => {
    await desktopJourney(info, async (page, app) => {
      const battle = await seedDrawBattle(page);
      await battle.waitForOpeningHand();
      await expect(battle.endTurnBtn).toBeEnabled();
      await app.evaluate(({ BrowserWindow }) => {
        BrowserWindow.getAllWindows()[0]!.webContents.send("alchemy:external-focus-lost");
      });
      await expect(page.getByTestId("game-menu")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("game-menu")).toHaveCount(0);
      await battle.endTurn();
      await expect(battle.endTurnBtn).toBeEnabled();
      await expect(battle.hand.first()).toBeVisible();
    });
  },
);

test(
  "last-Mana draw releases enemy/deck inspection and End Turn in Electron",
  { tag: "@interaction-canary" },
  async ({}, info) => {
    await lastManaJourney(info, false);
  },
);

test(
  "reduced-motion last-Mana draw releases inspection and End Turn in Electron",
  { tag: "@interaction-nightly" },
  async ({}, info) => {
    await lastManaJourney(info, true);
  },
);

test(
  "completed Campfire survives repeated activation and navigation in Electron",
  { tag: "@interaction-canary" },
  async ({}, info) => {
    await desktopJourney(info, async (page, app) => {
      await injectSaveState(page, {
        runDeck: [makeCard()],
        runPlayerHealth: 10,
        runMaxHealth: 30,
        activity: savedActivityFixture("campfire"),
      });
      await resumeInjectedRun(page);
      await page.getByRole("button", { name: /^Rest$/ }).click({ clickCount: 2 });
      await expect(page.getByRole("button", { name: /^Rest$/ })).toHaveCount(0);
      const profile = await app.evaluate(({ app: host }) => host.getPath("userData"));
      await expect.poll(() => readSave(profile)?.activeRun?.runPlayerHealth).toBeGreaterThan(10);
      const restoredHealth = readSave(profile)?.activeRun?.runPlayerHealth;
      await controllerInput(page).activate(page.getByRole("button", { name: "Continue", exact: true }));
      await expect(page.getByRole("button", { name: "Continue", exact: true })).toHaveCount(0);
      await page.getByRole("button", { name: "Open game menu" }).click();
      await controllerInput(page).activate(page.getByRole("button", { name: "Options", exact: true }));
      await expect(page.getByRole("heading", { name: "Options", exact: true })).toBeVisible();
      await expect.poll(() => readSave(profile)?.activeRun?.runPlayerHealth).toBe(restoredHealth);
    });
  },
);

test(
  "overlapping draws and autoplay takeover make real turn progress",
  { tag: "@interaction-nightly" },
  async ({}, info) => {
    await desktopJourney(info, async (page) => {
      const battle = await seedDrawBattle(page, 2);
      await battle.playFirstCard();
      await battle.playFirstCard();
      await battle.autoplayToggle.click();
      await expect.poll(() => battle.mana()).toBeGreaterThan(0);
      await battle.autoplayToggle.click();
      await expect(page.getByTestId("draw-pile").getByRole("button")).toHaveAttribute("aria-disabled", "false");
      await battle.endTurn();
    });
  },
);

test(
  "Armory transfer interruption preserves the committed loadout and dismissal clears focus",
  { tag: "@interaction-nightly" },
  async ({}, info) => {
    await desktopJourney(info, async (page, app) => {
      await openArmory(page);
      await selectArmorySlot(page, "body");
      await gearItemLocator(page, "Leather Armor").getByRole("button", { name: "Leather Armor", exact: true }).click();
      await app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0]!;
        const [width, height] = window.getSize();
        window.setSize(width - 20, height - 20);
      });
      await expect(
        equipmentSlotLocator(page, "body").locator("img:not([data-testid=armory-slot-background])"),
      ).toHaveCount(1);
      await page.getByRole("button", { name: "Search inventory", exact: true }).click();
      await page.getByRole("searchbox", { name: "Search inventory" }).fill("unlikely match");
      await page.keyboard.press("Escape");
      await expectUnfocused(page);
      const profile = await app.evaluate(({ app: host }) => host.getPath("userData"));
      await expect.poll(() => readSave(profile)?.gearLoadouts?.knight.body).toBe(bodyGear.instanceId);
      await equipmentSlotLocator(page, "body").click();
      await expect(gearItemLocator(page, "Leather Armor")).toBeVisible();
    });
  },
);

test(
  "native window switching preserves focus without opening the menu after resize",
  { tag: "@interaction-nightly" },
  async ({}, info) => {
    // Background launches intentionally cannot exercise native foreground focus.
    // oxlint-disable-next-line playwright/no-skipped-test -- Hidden local windows cannot prove native foreground focus; CI runs visibly in its virtual display.
    test.skip(
      ELECTRON_TEST_BACKGROUND,
      "Native focus requires the CI virtual display or an explicitly requested foreground run",
    );
    await desktopJourney(info, async (page, app) => {
      const battle = await seedDrawBattle(page);
      // Playwright forces document.hasFocus() true by default. This fresh app
      // must observe real native focus until desktopJourney closes it.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send("Emulation.setFocusEmulationEnabled", { enabled: false });
      await page.evaluate(() => window.alchemyDesktop!.setDisplayMode("windowed"));
      await expect
        .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.isFullScreen()))
        .toBe(false);
      await battle.endTurnBtn.focus();
      await page.keyboard.press("Alt+Tab");
      await expect(battle.endTurnBtn).toBeFocused();
      await page.keyboard.press("Alt+Shift+Tab");
      await expect(battle.endTurnBtn).toBeFocused();
      // Use a second native window as the focus destination rather than relying
      // on the desktop to take focus when the main window blurs.
      const otherWindowId = await app.evaluate(async ({ BrowserWindow }) => {
        const other = new BrowserWindow({ width: 320, height: 200 });
        await other.loadURL("about:blank");
        other.focus();
        return other.id;
      });
      try {
        await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(false);
        await expect(page.getByTestId("game-menu")).toHaveCount(0);
      } finally {
        await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.destroy(), otherWindowId);
      }
      const resized = await app.evaluate(({ BrowserWindow }) => {
        const window = BrowserWindow.getAllWindows()[0]!;
        const [width, height] = window.getSize();
        const size = [width - 20, height - 20];
        window.setSize(size[0]!, size[1]!);
        window.focus();
        return size;
      });
      await expect
        .poll(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getSize()))
        .toEqual(resized);
      await expect.poll(() => page.evaluate(() => document.hasFocus())).toBe(true);
      await expect(page.getByTestId("game-menu")).toHaveCount(0);
      await expect(battle.endTurnBtn).toBeFocused();
      await expect(page.getByText("Saving…", { exact: true })).toHaveCount(0);
      await expect(page.getByTestId("draw-pile").getByRole("button")).toHaveAttribute("aria-disabled", "false");
      await battle.endTurn();
    });
  },
);

test(
  "desktop save write failure recovers without locking play and survives relaunch",
  { tag: "@interaction-nightly" },
  async () => {
    const profile = fs.mkdtempSync(path.join(os.tmpdir(), "alchemy-electron-test-interaction-"));
    let app: ElectronApplication | undefined;
    try {
      app = await launchElectronApp({ packagedRenderer: true, profile });
      let page = await getElectronMainWindow(app);
      const errors = failOnRuntimeErrors(page);
      const battle = await seedDrawBattle(page);
      // Fault the isolated filesystem seam, preserving the acknowledged save.
      fs.mkdirSync(path.join(profile, "save.json.tmp"));
      fs.mkdirSync(path.join(profile, "save-recovery.json.tmp"));
      await battle.playFirstCard();
      await expect.poll(() => errors.length).toBe(2);
      expect(errors.splice(0)).toEqual([
        expect.stringMatching(/^\[storage\] Save data could not be written\s+Error: Failed to write desktop save file/),
        expect.stringMatching(
          /^\[storage\] Recovery save could not be written\s+Error: Failed to write desktop save file/,
        ),
      ]);
      fs.rmdirSync(path.join(profile, "save.json.tmp"));
      fs.rmdirSync(path.join(profile, "save-recovery.json.tmp"));
      const notice = page.getByRole("alert").filter({ hasText: "Couldn’t save" });
      await expect(notice).toBeVisible();
      await notice.getByRole("button", { name: "Retry", exact: true }).click();
      await expect(notice).toHaveCount(0);
      await battle.endTurn();
      await expect.poll(() => savedActivityData(readSave(profile)?.activeRun, "battle")?.battleState.turn).toBe(3);
      const acknowledged = savedActivityData(readSave(profile)?.activeRun, "battle")!.battleState;
      expect(errors).toEqual([]);
      await app.close();
      app = undefined;
      app = await launchElectronApp({ packagedRenderer: true, profile });
      page = await getElectronMainWindow(app);
      const resumedErrors = failOnRuntimeErrors(page);
      await resumeInjectedRun(page);
      const resumed = new BattlePage(page);
      await resumed.waitForOpeningHand();
      await expect.poll(() => resumed.playerHealth()).toBe(acknowledged.playerHealth);
      await expect.poll(() => resumed.enemyHealth()).toBe(acknowledged.enemyHealth);
      await expect(resumed.endTurnBtn).toBeEnabled();
      expect(resumedErrors).toEqual([]);
    } finally {
      await app?.close();
      fs.rmSync(profile, { recursive: true, force: true });
    }
  },
);
