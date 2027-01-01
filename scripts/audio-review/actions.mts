import type { ReviewAction } from "./core.mjs";

type Details = Omit<ReviewAction, "id" | "title" | "family">;
type Options = Pick<Details, "group" | "trigger" | "screens" | "evidence"> & Partial<Details>;

function action(id: string, title: string, family: string, options: Options): ReviewAction {
  return {
    id,
    title,
    family,
    current: null,
    currentState: options.current ? "playing" : "silent",
    priority: "P2",
    note: "",
    ...options,
  };
}

function battleOutcome(id: string, title: string, family: string, options: Partial<Details> = {}) {
  return action(id, title, family, {
    group: "Battle feedback",
    screens: ["battle"],
    trigger: `Resolved outcome: ${title}.`,
    current: `battleEventSounds.${id}`,
    note: "Group repeated outcomes; audio must not determine gameplay timing.",
    evidence: [
      "src/features/alchemy/run-loop/battle/controller-utils.ts",
      "src/features/alchemy/run-loop/battle/end-turn-ui.ts",
      "src/features/alchemy/run-loop/battle/battle-transfers.ts",
      "src/lib/audio/sfx.ts",
    ],
    ...options,
  });
}

function battleStatus(id: string, title: string, family: string, options: Partial<Details> = {}) {
  return action(id, title, family, {
    group: "Battle feedback",
    screens: ["battle"],
    trigger: `Resolved event: ${title}.`,
    note: "New semantic cue proposal. Avoid duplicating a simultaneous cast, hit or heal; Leech can reuse the existing heal acknowledgment.",
    evidence: ["src/features/alchemy/run-loop/battle/controller-utils.ts", "Docs/GAME_RULES.md"],
    ...options,
  });
}

function committedSelection(
  id: string,
  title: string,
  family: string,
  options: Partial<Details> & Pick<Details, "evidence" | "group" | "screens">,
) {
  return action(id, title, family, {
    trigger: `Committed result or meaningful selection: ${title}.`,
    note: "Use a success cue only after commit; an existing coin, shared progression, or card cue may already acknowledge a related outcome. Avoid stacking duplicates.",
    ...options,
  });
}

function ambience(id: string, title: string, family: string, options: Partial<Details> & Pick<Details, "screens">) {
  return action(id, title, family, {
    group: "Optional ambience",
    trigger: "Optional screen ambience below music and SFX; stop on departure.",
    note: "Loop seams and subjective fit are unverified. No shop-room take sufficiently free of modern detail was established; silence is a valid choice.",
    priority: "P3",
    evidence: ["src/lib/routing/screens.ts"],
    ...options,
  });
}

function installedBattleCue(id: string, title: string, family: string) {
  return action(`fit-${id}`, title, family, {
    group: "Battle feedback",
    screens: ["battle"],
    trigger: "One cue after the corresponding committed action or resolved outcome.",
    current: `battleEventSounds.${id}`,
    note: "Adopted from the approved Trinket/Alchemy mapping comparison; no new listening claim.",
    priority: "P1",
    evidence: ["src/lib/audio/sound-registry.ts", "src/features/alchemy/run-loop/battle/combat-sound-selection.ts"],
  });
}

function acceptedUiActions(group: string) {
  return (id: string, title: string, family: string, screens: string[], options: Partial<Details> = {}) =>
    action(id, title, family, {
      group,
      screens,
      trigger: `Accepted action: ${title}.`,
      current: `uiSounds.${id}`,
      evidence: [
        "src/lib/audio/sound-registry.ts",
        "src/features/alchemy/run-loop/shop/shop-commands-core.ts",
        "src/features/alchemy/meta/screens/armory/armory-overlays.tsx",
      ],
      ...options,
    });
}

const navigation = acceptedUiActions("Navigation");
const service = acceptedUiActions("Services");
const progression = acceptedUiActions("Progression");
const shopScreens = ["shop", "alchemist", "trinket-shop", "equipment-shop"];

const registrationNote =
  "Registry entries marked unused are proposals for activation, not evidence that this cue currently plays.";

const registeredCue = { note: registrationNote };

export const actions = [
  action("navigate", "Menus, Back, Continue and screen navigation", "click", {
    group: "Navigation",
    screens: [
      "menu",
      "options",
      "collection",
      "talents",
      "homestead",
      "armory",
      "game-mode-select",
      "character-select",
      "difficulty-select",
      "draft-deck",
      "game-over",
      "run-victory",
    ],
    trigger: "Accepted navigation by pointer or keyboard; do not replay on the current destination.",
    current: "uiSounds.navigate",
    currentState: "silent",
    evidence: ["src/components/ui/button.tsx", "src/features/alchemy/shared/ui/locked-menu-item.tsx"],
  }),
  action("pause", "Open and dismiss game menu", "click", {
    group: "Navigation",
    screens: ["battle"],
    trigger: "Open/close the game menu; preserve mute and background behavior.",
    current: "uiSounds.pause",
    currentState: "silent",
    evidence: ["src/App.tsx"],
  }),
  action("inspect", "Inspect cards, gear, enemies, tooltips and help", "quiet", {
    group: "Navigation",
    screens: ["collection", "armory", "battle", "options"],
    trigger: "Passive inspection, detail paging and help text.",
    note: "Visual focus and inspection suffice; avoid hover noise.",
    evidence: ["src/features/alchemy/shared/ui/cards/card-button.tsx"],
  }),
  action("selection", "Select tabs, filters, sorting and pagination", "click", {
    group: "Navigation",
    screens: ["collection", "armory", "talents", "homestead"],
    trigger: "A changed selection, including keyboard activation; one cue per meaningful change.",
    current: "uiSounds.selection",
    currentState: "silent",
    evidence: [
      "src/features/alchemy/meta/screens/collection-screen.tsx",
      "src/features/alchemy/meta/screens/armory-screen.tsx",
    ],
  }),
  action("settings-continuous", "Volume and continuous option adjustment", "quiet", {
    group: "Settings",
    screens: ["options"],
    trigger: "Dragging a slider; do not play a cue at every intermediate value.",
    evidence: ["src/features/alchemy/meta/screens/options/options-panels.tsx"],
  }),
  action("toggle-on", "Enable an option / autoplay", "toggle-on", {
    group: "Settings",
    screens: ["options", "battle"],
    trigger: "Accepted enable toggle.",
    current: "uiSounds.toggleOn",
    evidence: ["src/features/alchemy/meta/screens/options/options-panels.tsx"],
  }),
  action("toggle-off", "Disable an option / autoplay", "toggle-off", {
    group: "Settings",
    screens: ["options", "battle"],
    trigger: "Accepted disable toggle.",
    current: "uiSounds.toggleOff",
    evidence: ["src/features/alchemy/meta/screens/options/options-panels.tsx"],
  }),
  action("error", "Rejected action or locked content", "error", {
    group: "Navigation",
    screens: ["menu", "options", "game-mode-select", "character-select", "battle", "armory"],
    trigger: "An attempted action is rejected; show its reason.",
    current: "uiSounds.error",
    priority: "P1",
    evidence: [
      "src/features/alchemy/shared/ui/locked-menu-item.tsx",
      "src/features/alchemy/run-loop/battle/battle-card-play.ts",
    ],
  }),
  action("screen-transition", "Screen transition accent", "transition", {
    group: "Navigation",
    screens: ["menu"],
    trigger: "Committed major screen change; optional and lower priority.",
    current: "uiSounds.screenTransition",
    currentState: "silent",
    evidence: ["src/lib/audio/sound-registry.ts"],
  }),
  action("new-run", "Confirm mode, hero and difficulty / start run", "progress", {
    group: "Run setup",
    screens: ["game-mode-select", "character-select", "difficulty-select"],
    trigger: "Confirm setup and enter a new run; selection itself uses a quiet UI cue.",
    current: "uiSounds.newRun",
    evidence: ["src/features/alchemy/run-setup/run/new-run-initialization.ts"],
  }),
  action("loot-tick", "Earned amount counts up", "progress", {
    group: "Progression and rewards",
    screens: ["rewards", "mystery"],
    trigger: "One coin per step of a counting reward. Pitch rises to a ceiling.",
    current: "uiSounds.lootTick",
    evidence: ["src/lib/audio/sfx.ts"],
  }),
  action("loot-land", "Earned amount finishes counting", "progress", {
    group: "Progression and rewards",
    screens: ["rewards", "mystery"],
    trigger: "A counting reward reaches its total.",
    current: "uiSounds.lootLand",
    evidence: ["src/features/alchemy/shared/ui/use-rolling-number.ts"],
  }),
  ...[1, 2, 3].map((step) =>
    action(`talent-step-${step}`, `Talent XP bar passes level ${step}${step === 3 ? " or more" : ""}`, "progress", {
      group: "Progression and rewards",
      screens: ["run-victory"],
      trigger: "A short note for each level a bar passes on its way to the last.",
      current: `uiSounds.talentStep${step}`,
      evidence: ["src/features/alchemy/run-loop/screens/use-talent-xp-replay.ts"],
    }),
  ),
  ...[1, 2, 3, 4].map((level) =>
    action(
      `talent-level-${level}`,
      `Talent XP bar stops ${level} level${level === 1 ? "" : "s"} up${level === 4 ? " or more" : ""}`,
      "progress",
      {
        group: "Progression and rewards",
        screens: ["run-victory"],
        trigger: "The level a bar stops on rings the same chord, higher the more it gained.",
        current: `uiSounds.talentLevel${level}`,
        evidence: ["src/features/alchemy/run-loop/screens/use-talent-xp-replay.ts"],
      },
    ),
  ),
  action("item-collect", "Gear or Trinket collected", "progress", {
    group: "Progression and rewards",
    screens: ["rewards", "shop"],
    trigger: "A claimed or bought item hops in place.",
    current: "uiSounds.itemCollect",
    evidence: ["src/features/alchemy/shared/ui/collect-hop.ts"],
  }),
  action("corrupt-burst", "Corrupted card revealed", "progress", {
    group: "Progression and rewards",
    screens: ["corruption"],
    trigger: "The chosen card chars through and the changed card appears.",
    current: "uiSounds.corruptBurst",
    evidence: ["src/lib/animation/card-ceremony.ts"],
  }),
  action("transmute-gather", "Transmutation begins", "progress", {
    group: "Progression and rewards",
    screens: ["transmutation"],
    trigger: "The card's picture starts to melt.",
    current: "uiSounds.transmuteGather",
    evidence: ["src/lib/animation/card-ceremony.ts"],
  }),
  action("transmute-burst", "Transmuted card revealed", "progress", {
    group: "Progression and rewards",
    screens: ["transmutation"],
    trigger: "The altered card sets.",
    current: "uiSounds.transmuteBurst",
    evidence: ["src/lib/animation/card-ceremony.ts"],
  }),
  action("brew-burst", "Finished Potion revealed", "progress", {
    group: "Progression and rewards",
    screens: ["campfire", "alchemist"],
    trigger: "The mixed brew froths over and leaves the Potion.",
    current: "uiSounds.brewBurst",
    evidence: ["src/lib/animation/card-ceremony.ts"],
  }),
  action("draft-select", "Draft or deselect a starter card", "paper", {
    group: "Run setup",
    screens: ["draft-deck"],
    trigger: "Accepted starter-draft selection or removal.",
    current: "uiSounds.draftSelect",
    evidence: ["src/features/alchemy/run-setup/screens/draft-deck-screen.tsx"],
  }),
  action("draft-complete", "Complete starter draft", "progress", {
    group: "Run setup",
    screens: ["draft-deck"],
    trigger: "Confirm a valid complete draft.",
    current: "uiSounds.draftComplete",
    evidence: ["src/features/alchemy/run-setup/run/new-run-initialization.ts"],
  }),
  action("resume", "Resume saved run", "click", {
    group: "Run setup",
    screens: ["menu"],
    trigger: "Return to the saved run; do not replay rewards, attacks or summons.",
    current: "uiSounds.resumeRun",
    currentState: "silent",
    evidence: ["src/features/alchemy/shared/stores/persistence/run-resume-codec.ts"],
  }),
  action("save", "Automatic save / successful hydration", "quiet", {
    group: "Settings",
    screens: ["menu", "options"],
    trigger: "Automatic save and restore need no routine audible interruption.",
    evidence: ["Docs/RUN_STATE.md"],
  }),
  action("destructive-confirm", "Confirm abandon, reset or quit", "error", {
    group: "Settings",
    screens: ["options", "menu", "battle"],
    trigger: "Only after the user confirms; sound reinforces the visible outcome and never delays saving.",
    current: "uiSounds.destructiveConfirm",
    note: "Compare a subdued negative cue; ordinary cancel uses navigation.",
    evidence: ["src/features/alchemy/shared/stores/commands/run-lifecycle.ts"],
  }),
  battleOutcome("enemyHit", "Enemy takes an impact", "impact", { priority: "P1" }),
  battleOutcome("playerHit", "Hero takes an impact", "impact", { priority: "P1" }),
  battleOutcome("hitWeight", "Weight under consecutive hits", "impact"),
  battleOutcome("blockAbsorb", "Block absorbs damage", "parry", { priority: "P1" }),
  battleOutcome("blockBreak", "Block breaks", "parry", { priority: "P1" }),
  battleOutcome("critHit", "Critical hit", "critical", {
    current: "battleEventSounds.hitCritical",
    note: registrationNote,
  }),
  battleOutcome("stunProc", "Stunned", "heavy"),
  battleOutcome("freezeProc", "Frozen", "ice"),
  battleOutcome("burnTick", "Burn damage over time", "fire", registeredCue),
  battleOutcome("poisonTick", "Poison damage over time", "poison", registeredCue),
  battleOutcome("bleedTick", "Bleed damage over time", "bleed-tick-soft-impact", registeredCue),
  battleOutcome("playerHeal", "Hero restores Health", "heal"),
  battleOutcome("consumeCard", "Consume a card", "shuffle", {
    currentState: "registered-unused",
    note: registrationNote,
  }),
  battleOutcome("drawCards", "Draw batch acknowledgment", "paper", {
    currentState: "silent",
    note: registrationNote,
  }),
  battleOutcome("drawTransfer", "Card enters hand", "paper", { priority: "P1" }),
  battleOutcome("endTurn", "End Turn acknowledgment", "page", registeredCue),
  battleOutcome("wishAppear", "Wish choices appear", "wish", registeredCue),
  battleOutcome("gainGold", "Gold is gained", "coins"),
  battleOutcome("deathsDoor", "Death’s Door / boss-route warning", "danger", {
    screens: ["battle", "destination"],
  }),
  battleOutcome("sliceDeath", "Enemy dies", "death"),
  battleStatus("dodge", "Dodge avoids an attack", "transition", {
    current: "battleEventSounds.dodge",
  }),
  battleStatus("armor", "Armor stripped", "parry", {
    current: "battleEventSounds.armorStrip",
    currentState: "silent",
    note: "Intentionally silent; the triggering card or enemy action supplies its authored cue.",
  }),
  battleStatus("armor-gain", "Armor gained", "equip", { current: "battleEventSounds.armorGain" }),
  battleStatus("forge-status", "Forge gained", "forge", { current: "battleEventSounds.forgeGain" }),
  battleStatus("thorns", "Thorns retaliation", "nature"),
  battleStatus("leech", "Leech restoration", "quiet"),
  battleStatus("wildfire", "Wildfire triggers", "fire", { current: "battleEventSounds.wildfire" }),
  battleOutcome("shatter", "Shatter triggers", "ice"),
  battleOutcome("frostfire", "Frostfire triggers", "ice"),
  battleOutcome("rupture", "Rupture triggers", "bleed-tick-soft-impact"),
  battleOutcome("toxicShock", "Toxic Shock triggers", "poison"),
  battleOutcome("consecration", "Consecration triggers", "holy"),
  battleOutcome("bloodboil", "Bloodboil triggers", "bleed-tick-soft-impact"),
  battleStatus("mana-change", "Mana restoration or loss", "mana", {
    current: "battleEventSounds.manaChange",
    note: "Standalone feedback only; suppressed when the source has a focal cue.",
  }),
  battleStatus("status-purge", "Purge / remove a harmful status", "heal", {
    current: "battleEventSounds.purge",
    note: "Standalone feedback only; suppressed when the source has a focal cue.",
  }),
  battleStatus("haste", "Haste extra turn", "transition", { current: "battleEventSounds.haste" }),
  battleStatus("no-effect", "Accepted action has no effect", "quiet"),
  navigation("gearMove", "Move or equip Gear", "equip", ["armory"]),
  navigation("cardHover", "Card hover / focus", "quiet", ["battle", "collection"], {
    currentState: "silent",
  }),
  navigation("cardDrag", "Card drag begins", "paper", ["battle"], {
    currentState: "registered-unused",
  }),
  service("shopBuy", "Successful paid purchase", "coins", shopScreens, { priority: "P1" }),
  service("shopRefresh", "Successful shop refresh", "shuffle", shopScreens),
  service("shopRemove", "Successful Card Shop removal", "paper", ["shop"]),
  service("campfireRest", "Rest at Campfire", "rest", ["campfire"], {
    currentState: "registered-unused",
  }),
  service("alchemistMix", "Mix or strengthen a Potion", "brew", ["alchemist"], { priority: "P1" }),
  progression("talentUnlock", "Talent unlock and shared progression cue", "progress", [
    "talents",
    "homestead",
    "rewards",
    "armory",
    "mystery",
  ]),
  navigation("collectionPage", "Collection page turn", "page", ["collection"], {
    currentState: "silent",
  }),
  navigation("musicBoxMystery", "Mystery entry or successful Corruption", "wish", ["mystery", "corruption"]),
  progression("packOpen", "Open a pack", "shuffle", ["rewards"], {
    currentState: "registered-unused",
  }),
  progression("salvage", "Successful Gear salvage", "salvage", ["armory"], { priority: "P1" }),
  committedSelection("shop-free", "Free purchase or free service success", "coins", {
    group: "Services",
    screens: shopScreens,
    evidence: ["src/features/alchemy/run-loop/shop/shop-commands-core.ts"],
  }),
  committedSelection("shop-select", "Inspect/select a shop offering or service ingredient", "click", {
    group: "Services",
    screens: shopScreens,
    current: "uiSounds.shopSelect",
    evidence: ["src/features/alchemy/run-loop/shop/ui/purchasable-shop-item.tsx"],
  }),
  committedSelection("camp-brew", "Brew a Potion at Campfire", "brew", {
    group: "Services",
    screens: ["campfire"],
    current: "uiSounds.campBrew",
    evidence: ["src/features/alchemy/run-loop/screens/campfire-screen.tsx"],
  }),
  committedSelection("transmute-select", "Select surrendered and replacement cards", "paper", {
    group: "Services",
    screens: ["transmutation"],
    current: "uiSounds.transmuteSelect",
    evidence: ["src/features/alchemy/run-loop/screens/transmutation-screen.tsx"],
  }),
  committedSelection("transmute", "Confirm Transmutation", "wish", {
    group: "Services",
    screens: ["transmutation"],
    evidence: ["src/features/alchemy/run-loop/screens/transmutation-screen.tsx"],
  }),
  committedSelection("corrupt-select", "Select a card for Corruption", "paper", {
    group: "Services",
    screens: ["corruption"],
    current: "uiSounds.corruptSelect",
    evidence: ["src/features/alchemy/run-loop/screens/corruption-screen.tsx"],
  }),
  committedSelection("mystery-choice", "Commit a Mystery choice", "wish", {
    group: "Services",
    screens: ["mystery"],
    evidence: ["src/features/alchemy/run-loop/navigation/mystery-event-navigation.ts"],
  }),
  committedSelection("map-node", "Select and enter a destination / Labyrinth room", "click", {
    group: "Exploration",
    screens: ["destination", "labyrinth-map"],
    current: "uiSounds.mapNode",
    evidence: ["src/features/alchemy/run-loop/screens/destination-screen.tsx"],
  }),
  committedSelection("map-reveal", "New Labyrinth floor or room reveal", "page", {
    group: "Exploration",
    screens: ["labyrinth-map"],
    evidence: ["Docs/UI_LABYRINTH.md"],
  }),
  committedSelection("reward-select", "Inspect/select a reward", "paper", {
    group: "Services",
    screens: ["rewards"],
    evidence: ["src/features/alchemy/run-loop/screens/rewards-screen.tsx"],
  }),
  committedSelection("materials", "Materials are awarded", "equip", {
    group: "Progression",
    screens: ["rewards", "mystery", "game-over", "run-victory"],
    evidence: ["src/features/alchemy/shared/stores/run-materials.ts"],
  }),
  committedSelection("boon", "Gain a Boon or Trinket", "holy", {
    group: "Progression",
    screens: ["rewards", "mystery", "trinket-shop"],
    evidence: ["src/features/alchemy/run-loop/screens/mystery/mystery-screen.tsx"],
  }),
  committedSelection("wildwood", "Remove a card at Wildwood", "shuffle", {
    group: "Services",
    screens: ["wildwood-removal"],
    evidence: ["src/features/alchemy/run-loop/screens/wildwood-removal-screen.tsx"],
  }),
  committedSelection("craft-select", "Select crafting recipe, material and quality", "click", {
    group: "Progression",
    screens: ["armory"],
    evidence: ["src/features/alchemy/meta/screens/armory/parts/crafting-strip.tsx"],
  }),
  committedSelection("loadout", "Switch or move a loadout / unequip", "equip", {
    group: "Progression",
    screens: ["armory"],
    evidence: ["src/features/alchemy/meta/screens/armory-screen.tsx"],
  }),
  committedSelection("bond", "Increase companion Bond", "progress", {
    group: "Progression",
    screens: ["homestead"],
    current: "uiSounds.bond",
    evidence: ["src/features/alchemy/meta/screens/homestead-screen.tsx"],
  }),
  committedSelection("unlock-content", "New hero, mode, difficulty or Collection discovery", "progress", {
    group: "Progression",
    screens: ["collection", "game-mode-select", "character-select", "difficulty-select"],
    evidence: ["src/lib/game-data/character-unlocks.ts"],
  }),
  action("craft", "Craft Gear successfully", "forge", {
    group: "Progression",
    screens: ["armory"],
    trigger: "Successful Gear crafting commit.",
    current: "uiSounds.craft",
    priority: "P1",
    evidence: ["src/features/alchemy/meta/screens/armory-screen.tsx"],
  }),
  action("reward-claim", "Accept a reward", "progress", {
    group: "Progression",
    screens: ["rewards"],
    trigger: "Committed reward selection.",
    current: "uiSounds.talentUnlock",
    evidence: ["src/features/alchemy/run-loop/run/run-flow.ts"],
  }),
  action("homestead-upgrade", "Upgrade Homestead", "forge", {
    group: "Progression",
    screens: ["homestead"],
    trigger: "Committed Homestead upgrade.",
    current: "uiSounds.homesteadBuild",
    evidence: ["src/features/alchemy/meta/screens/homestead-screen.tsx"],
  }),
  action("mystery-benefit", "Positive Mystery result", "progress", {
    group: "Services",
    screens: ["mystery"],
    trigger: "Committed positive Mystery reward.",
    current: "uiSounds.talentUnlock",
    evidence: ["src/features/alchemy/run-loop/screens/mystery/mystery-screen.tsx"],
  }),
  action("victory", "Battle victory", "victory", {
    group: "Outcomes",
    screens: ["battle", "rewards"],
    trigger: "Resolved battle victory, including Gold awarded.",
    current: "stingerSounds.victory",
    priority: "P1",
    evidence: ["src/features/alchemy/run-loop/run/run-flow-victory.ts"],
  }),
  action("run-victory", "Complete a run", "victory", {
    group: "Outcomes",
    screens: ["run-victory"],
    trigger: "Final run completion; avoid repeating the battle victory stinger.",
    current: "stingerSounds.runVictory",
    evidence: ["src/features/alchemy/run-loop/run/run-flow-victory.ts"],
  }),
  action("defeat", "Run defeat", "defeat", {
    group: "Outcomes",
    screens: ["game-over"],
    trigger: "Resolved defeat transition.",
    current: "stingerSounds.defeat",
    priority: "P1",
    evidence: ["src/features/alchemy/shared/stores/commands/run-lifecycle.ts"],
  }),
  ambience("amb-camp", "Campfire ambience", "amb-fire", {
    screens: ["campfire"],
    current: "screenAmbienceSounds.campfire",
  }),
  ambience("amb-forge", "Forge / Armory ambience", "amb-fire", { screens: ["armory"] }),
  ambience("amb-forest", "Exploration / Homestead ambience", "amb-forest", {
    screens: ["destination", "homestead"],
  }),
  ambience("amb-labyrinth", "Labyrinth / Mystery ambience", "amb-cave", {
    screens: ["labyrinth-map", "mystery"],
    current: "screenAmbienceSounds.labyrinth-map",
  }),
  ambience("amb-alchemy", "Alchemist / Transmutation ambience", "amb-alchemy", {
    screens: ["alchemist", "transmutation"],
  }),
  ambience("amb-shop", "Optional shop ambience", "quiet", {
    screens: ["shop", "trinket-shop", "equipment-shop"],
  }),
  action("block-gain", "Gain Block", "parry", {
    group: "Battle",
    screens: ["battle"],
    trigger: "Resolved standalone gain block.",
    current: "battleEventSounds.blockGain",
    note: "Suppressed when the source has a focal cue.",
    evidence: ["src/features/alchemy/run-loop/battle/combat-sound-selection.ts"],
  }),
  action("thorns-gain", "Gain Thorns", "nature", {
    group: "Battle",
    screens: ["battle"],
    trigger: "Resolved standalone gain thorns.",
    current: "battleEventSounds.thornsGain",
    note: "Suppressed when the source has a focal cue.",
    evidence: ["src/features/alchemy/run-loop/battle/combat-sound-selection.ts"],
  }),
  installedBattleCue("hitBurnCritical", "Hit burn critical", "fire"),
  installedBattleCue("hitFreezeCritical", "Hit freeze critical", "ice"),
  installedBattleCue("hitStunCritical", "Hit stun critical", "heavy"),
  installedBattleCue("hitPiercingCritical", "Hit piercing critical", "poison"),
  installedBattleCue("hitHolyCritical", "Hit holy critical", "holy"),
  installedBattleCue("slashCritical", "Slash critical", "critical"),
  installedBattleCue("stabCritical", "Stab critical", "critical"),
  installedBattleCue("astralBurn", "Astral burn", "fire"),
  installedBattleCue("astralFreeze", "Astral freeze", "ice"),
  installedBattleCue("astralPiercing", "Astral piercing", "poison"),
  installedBattleCue("astralBurnCritical", "Astral burn critical", "fire"),
  installedBattleCue("astralFreezeCritical", "Astral freeze critical", "ice"),
  installedBattleCue("astralPiercingCritical", "Astral piercing critical", "poison"),
  installedBattleCue("hitBurn", "Hit burn", "fire"),
  installedBattleCue("hitFreeze", "Hit freeze", "ice"),
  installedBattleCue("hitStun", "Hit stun", "heavy"),
  installedBattleCue("hitPiercing", "Hit piercing", "poison"),
  installedBattleCue("hitHoly", "Hit holy", "holy"),
  installedBattleCue("cleanse", "Cleanse", "heal"),
  action("fit-corrupt", "Corrupt", "wish", {
    group: "Progression",
    screens: ["corruption"],
    trigger: "One cue after the corresponding committed action or resolved outcome.",
    current: "uiSounds.corrupt",
    note: "Adopted from the approved Trinket/Alchemy mapping comparison; no new listening claim.",
    priority: "P1",
    evidence: ["src/lib/audio/sound-registry.ts", "src/features/alchemy/run-loop/battle/combat-sound-selection.ts"],
  }),
];
