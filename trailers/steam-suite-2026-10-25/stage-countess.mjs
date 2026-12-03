import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { log } from "node:console";
import { closeCaptureSession, startCaptureServer } from "../../scripts/trailers/capture-server.mjs";
import { chromium } from "@playwright/test";

const mace = { instanceId: "story-mace", definitionId: "mace-basic", affixes: [{ id: "flat-stun", value: 1 }] };
const shield = {
  instanceId: "story-shield",
  definitionId: "kite-shield-basic",
  affixes: [
    { id: "block-gain", value: 1 },
    { id: "start-block", value: 4 },
  ],
};
const plate = {
  instanceId: "story-plate",
  definitionId: "leather-armor-basic",
  affixes: [{ id: "max-health", value: 7 }],
};
const wintersCredit = { instanceId: "director-winters-credit", definitionId: "winters-credit", affixes: [] };

const basicHands = { "main-hand": mace, "off-hand": shield };
const handEffects = { startBlock: 4, flatBlockGained: 1, flatStunDamage: 1 };

export const countessProfiles = {
  wintersCredit: {
    points: { block: 4 },
    rooms: 7,
    equipped: { "left-accessory": wintersCredit },
    gearRollSource: "getUniqueAffixView(winters-credit),catalog-authored values",
  },
  starter: {
    points: { block: 2 },
    rooms: 7,
    equipped: {},
    gearRollSource: "No equipped gear; unmodified starter deck and two Block talents",
  },
  earlyGear: {
    points: { block: 2 },
    rooms: 15,
    equipped: basicHands,
    expectedEffects: handEffects,
    gearRollSource:
      "Two Basic items; canonical affinity pools, legal1-2affix counts and minimum Basic roll values; equipGear validated the Mace+Kite Shield hand pair",
    plausibility:
      "ActII boss after15encounters; two Block talents(40XP),two ordinary low-roll items,no uniques,trinkets,extraMana or customcards",
  },
  midgame: {
    points: { block: 4, stun: 2 },
    rooms: 15,
    equipped: { ...basicHands, body: plate },
    expectedEffects: handEffects,
    gearRollSource:
      "Three Basic items; canonical affinity pools, legal1-2affix counts and minimum Basic roll values; equipGear validated the Mace+Kite Shield hand pair",
    plausibility:
      "ActII boss after15encounters; six talents across Block and Stun,three ordinary low-roll items,no uniques,trinkets,extraMana or customcards",
  },
};

function knightEquipment(gear, equipped) {
  const inventory = gear.createEmptyGearInventories();
  inventory.knight = Object.values(equipped);
  let loadouts = gear.createEmptyGearLoadouts();
  for (const [slot, item] of Object.entries(equipped)) {
    const definition = gear.gearDefinitions[item.definitionId];
    if (item.affixes.length) {
      if (definition.rarity !== "basic" || item.affixes.length > 2) throw new Error("Modest gear only");
      const pool = gear.buildEligibleAffixPool(definition);
      for (const roll of item.affixes) {
        const row = pool.find((candidate) => candidate.id === roll.id);
        if (!row || roll.value < row.roll.basic.min || roll.value > row.roll.basic.max)
          throw new Error(`Invalid catalog roll: ${item.definitionId} / ${roll.id}`);
      }
    }
    loadouts = gear.equipGear(loadouts, "knight", slot, item, inventory.knight);
    if (loadouts.knight[slot] !== item.instanceId)
      throw new Error(`Incompatible gear: ${item.definitionId} in ${slot}`);
  }
  return { inventory, loadouts };
}

export async function stageCountess(setup) {
  const root = path.resolve(import.meta.dirname, "../..");
  const out = path.resolve(process.argv[2]);
  if (fs.existsSync(out) && fs.readdirSync(out).length) throw new Error("Choose a fresh staging directory");
  fs.mkdirSync(out, { recursive: true });
  const write = (name, value) => fs.writeFileSync(path.join(out, name), JSON.stringify(value, null, 2) + "\n");
  const server = await startCaptureServer(root);
  let browser;
  try {
    const game = await server.ssrLoadModule("/src/lib/game-data/index.ts");
    const gear = await server.ssrLoadModule("/src/lib/gear/index.ts");
    const { buildActiveRunSave, readSavedGame } = await server.ssrLoadModule("/tests/e2e/save-injection.ts");
    const { savedActivityFixture } = await server.ssrLoadModule("/tests/fixtures/run-activity.ts");
    const scenarios = await server.ssrLoadModule("/tests/trailers/scenarios.ts");
    const { waitForBattleReady } = await server.ssrLoadModule("/performance/battle-setup.ts");

    const talentXP = {};
    const unlockedTalents = {};
    for (const [keyword, points] of Object.entries(setup.points)) {
      talentXP[keyword] = game.xpThresholdForPoints(points);
      unlockedTalents[keyword] = game
        .getTalentsForKeyword(keyword)
        .slice(0, points)
        .map((talent) => talent.id);
    }
    const { inventory, loadouts } = knightEquipment(gear, setup.equipped);
    const maxHealth =
      game.computeStartingMaxHealth(talentXP) +
      gear.computeGearManifest("knight", inventory.knight, loadouts).maxHealth;
    const profile = {
      ...buildActiveRunSave({
        characterId: "knight",
        runDeck: game.getStartingDeck("knight").map((c, i) => ({ ...c, uid: i + 1 })),
        runPlayerHealth: maxHealth,
        runMaxHealth: maxHealth,
        currentAct: 2,
        roomsEncountered: setup.rooms,
        destinationIndexInAct: 7,
        completedDestinations: Array(setup.rooms).fill("Normal Combat"),
        gold: 85,
        autoEndTurn: false,
        selectedDifficulty: "difficulty-1",
        activity: savedActivityFixture("destination", {
          destinations: ["Boss Combat"],
          selectedBossId: "blood-countess",
          lastVictoryEnemyType: null,
          lastVictoryContentSystem: null,
        }),
      }),
      talentXP,
      unlockedTalents,
      gearInventories: inventory,
      gearLoadouts: loadouts,
      autoEquip: false,
    };
    write("profile-before-battle.json", profile);
    write("loadout-provenance.json", {
      purpose: "Staged legal build using unmodified catalog definitions;not an uninterrupted earned run",
      hero: "knight",
      deck: "getStartingDeck(knight),unmodified",
      talents: setup.points.stun ? unlockedTalents : unlockedTalents.block,
      talentXP,
      computedMaxHealth: maxHealth,
      gear: inventory.knight,
      gearRollSource: setup.gearRollSource,
      plausibility: setup.plausibility,
      noBattleStatOverrides: true,
      sourceRevision: process.env.ALCHEMY_SOURCE_REVISION ?? null,
    });
    browser = await chromium.launch({ channel: "chromium", headless: true });
    const context = await browser.newContext({
      baseURL: `http://127.0.0.1:${server.httpServer.address().port}`,
      viewport: { width: 1920, height: 1080 },
    });
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    await scenarios.openTrailerScene(page, { scene: "checkpoint", hero: "knight", seed: 42, lyrics: true }, profile);
    await page.getByRole("button", { name: "Boss - Act II", exact: true }).click();
    await waitForBattleReady(page);
    await page.waitForTimeout(800);
    const saved = await readSavedGame(page);
    write("countess-ready.json", saved);
    const state = saved.activeRun.activity.data.battleState;
    if (state.playerMaxHealth !== maxHealth)
      throw new Error("Native maximum Health differs from the canonical talent+gear calculation");
    for (const [effect, value] of Object.entries(setup.expectedEffects ?? {})) {
      if (state.gearEffects[effect] !== value) throw new Error(`Native gear manifest differs for ${effect}`);
    }
    write("staging-review.json", {
      enemy: state.currentEnemy.id,
      health: [state.playerHealth, state.playerMaxHealth, state.enemyHealth, state.enemyMaxHealth],
      block: state.playerStatuses.block,
      forge: state.playerStatuses.forge,
      hand: state.hand.map((c) => ({ id: c.id, title: c.title, cost: c.cost, uid: c.uid })),
      talents: state.talentEffects,
      gear: state.gearEffects,
    });
    await page.screenshot({ path: path.join(out, "countess-ready.png") });
    log(
      JSON.stringify({
        enemy: state.currentEnemy.id,
        health: [state.playerHealth, state.playerMaxHealth, state.enemyHealth, state.enemyMaxHealth],
        block: state.playerStatuses.block,
        hand: state.hand.map((c) => c.title),
      }),
    );
  } finally {
    await closeCaptureSession(browser, server);
  }
}
