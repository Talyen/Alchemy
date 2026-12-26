// ── Restricted-import / syntax fragments ─────────────────────────────────────
// Flat config replaces no-restricted-imports / no-restricted-syntax per block.
// Compose unions explicitly so later layer blocks do not wipe earlier bans.

/** @typedef {{ group: string | string[], message: string, allowImportNames?: string[] }} ImportPattern */
/** @typedef {{ name: string, message: string, importNames?: string[] }} ImportPath */
/** @typedef {{ selector: string, message: string }} SyntaxSelector */

/** @param {string | string[]} group @param {string} message @returns {ImportPattern[]} */
function importPattern(group, message) {
  return [{ group, message }];
}

/** @param {string} selector @param {string} message @returns {SyntaxSelector[]} */
function syntaxSelector(selector, message) {
  return [{ selector, message }];
}

/**
 * @param {{ paths?: ImportPath[], patterns?: ImportPattern[] }} opts
 * @returns {["error", { paths?: ImportPath[], patterns?: ImportPattern[] }]}
 */
export function restrictedImports({ paths = [], patterns = [] }) {
  const opts = {};
  if (paths.length > 0) opts.paths = paths;
  if (patterns.length > 0) opts.patterns = patterns;
  return ["error", opts];
}

/**
 * @param {...SyntaxSelector} selectors
 * @returns {["error", ...SyntaxSelector[]]}
 */
export function restrictedSyntax(...selectors) {
  return ["error", ...selectors];
}

/** Always compose layer fragments explicitly — flat config replaces no-restricted-imports. */
export function layerImports(...fragments) {
  return restrictedImports({ patterns: fragments.flat() });
}

export function layerImportsWithPaths(paths, ...fragments) {
  return restrictedImports({ paths, patterns: fragments.flat() });
}

export const BARREL_PATTERNS = [
  "lib/audio",
  "lib/game-data",
  "lib/battle",
  "lib/validation",
  "lib/content-validation",
  "lib/game-constants",
  "features/alchemy/shared/utils",
  "features/alchemy/shared/storage",
].map((barrel) => ({
  group: [`@/${barrel}/*`, `**/${barrel}/*`],
  ...(barrel === "lib/game-data" ? { allowImportNames: ["hydrateCard"] } : {}),
  message: `Import from @/${barrel} (barrel) instead of deep paths.`,
}));

export const LIB_NO_FEATURES = importPattern(
  ["@/features/**", "**/features/**"],
  "lib/ must not import from features/. Move shared types to lib/.",
);

/** @type {ImportPattern[]} — subset of BARREL_PATTERNS relevant inside src/lib (no features barrels). */
export const LIB_BARREL_PATTERNS = BARREL_PATTERNS.filter((pattern) =>
  pattern.group.some((g) => g.includes("@/lib/") || g.includes("/lib/")),
);

export const GAME_DATA_NO_BATTLE = importPattern(
  ["@/lib/battle", "@/lib/battle/**"],
  "game-data must not import battle runtime. Handlers live in lib/battle/effect-handlers/.",
);

/** @type {ImportPath[]} */
export const LIB_NO_FRAMEWORK_PATHS = [
  { name: "react", message: "src/lib must stay React-free." },
  { name: "react-dom", message: "src/lib must stay React-free." },
  { name: "react-dom/client", message: "src/lib must stay React-free." },
  { name: "react-dom/server", message: "src/lib must stay React-free." },
  { name: "lucide-react", message: "src/lib must stay React-free. Map icon ids in features." },
];

/** @type {ImportPath[]} — presentation-only RNG must not leak into gameplay/battle code. */
export const GAMEPLAY_NO_UNSAFE_RANDOM_PICK = [
  {
    name: "@/lib/rng",
    importNames: ["pickRandomUnsafe"],
    message:
      "pickRandomUnsafe is presentation-only (audio variation, canvas decoration). Gameplay must draw persisted run streams or getBattleRng(state).",
  },
  {
    name: "@/lib/rng/index",
    importNames: ["pickRandomUnsafe"],
    message:
      "pickRandomUnsafe is presentation-only (audio variation, canvas decoration). Gameplay must draw persisted run streams or getBattleRng(state).",
  },
];

/** @type {ImportPath[]} — snapshot-only placeholderRng must never reach live combat/gameplay. */
export const NO_PLACEHOLDER_RNG = [
  {
    name: "@/lib/rng",
    importNames: ["placeholderRng"],
    message:
      "placeholderRng always draws zero and is for UI-default battle snapshots only; never use it in live gameplay.",
  },
  {
    name: "@/lib/rng/index",
    importNames: ["placeholderRng"],
    message:
      "placeholderRng always draws zero and is for UI-default battle snapshots only; never use it in live gameplay.",
  },
];

/** @type {ImportPath[]} — SaveDataSchema is load-tolerant; raw-version acceptance belongs to save-candidates.ts. */
export const NO_DIRECT_SAVE_DATA_SCHEMA = [
  {
    name: "@/lib/validation",
    importNames: ["SaveDataSchema"],
    message:
      "SaveDataSchema bypasses raw-version acceptance; parse saves via candidate evaluation (save-candidates.ts).",
  },
  {
    name: "@/lib/validation/index",
    importNames: ["SaveDataSchema"],
    message:
      "SaveDataSchema bypasses raw-version acceptance; parse saves via candidate evaluation (save-candidates.ts).",
  },
];

/** @type {ImportPath[]} */
export const BATTLE_NO_FRAMEWORK_PATHS = [
  ...LIB_NO_FRAMEWORK_PATHS,
  { name: "zustand", message: "lib/battle must stay framework-agnostic." },
  // Presentation-only RNG must not leak into battle determinism.
  ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK,
];

export const BATTLE_NO_FEATURES = importPattern(
  ["@/features/**", "**/features/**"],
  "lib/battle must not import from features/.",
);

/** @type {ImportPattern[]} */
export const DOMAIN_STORE_PATTERNS = [
  {
    group: [
      "**/session-gameplay-store",
      "**/gameplay-state-store",
      "**/gameplay-state-reads",
      "**/gameplay-state",
      "@/features/alchemy/shared/stores/react/gameplay-state-store",
    ],
    message: "Import capability reads, writes, commands, or run-lifecycle instead of the low-level gameplay aggregate.",
  },
  {
    group: [
      "**/gameplay-command",
      "**/transaction-internal",
      "**/readonly-view",
      "**/boundary-data",
      "**/session-runtime",
      "**/gear-session-command",
      "**/gear-actions",
    ],
    message:
      "Raw gameplay drafts and read-facade internals are store-owned; use readonly transactions and domain operations.",
  },
];

export const WRITE_PORT_PATTERNS = importPattern(
  [
    "**/shared/stores/commands/write",
    "**/shared/stores/commands/write/*",
    "@/features/alchemy/shared/stores/commands/write",
    "@/features/alchemy/shared/stores/commands/write/*",
  ],
  "Import gameplay writes from @/features/alchemy/shared/stores/commands/run-session-write-port, never from ./write/* directly.",
);

export const ORCHESTRATION_NO_SCREENS = importPattern(
  [
    ...["meta", "run-setup", "run-loop"].flatMap((phase) => [
      `@/features/alchemy/${phase}/screens`,
      `@/features/alchemy/${phase}/screens/*`,
      `@/features/alchemy/${phase}/screens/**`,
      `**/features/alchemy/${phase}/screens/**`,
    ]),
    "**/features/alchemy/screens/**",
  ],
  "Orchestration must not import screen components. Wire screens from app/screen-routes.",
);

/** @type {ImportPattern[]} */
export const SCREENS_NO_ORCHESTRATION = [
  {
    group: [
      "@/features/alchemy/run-loop/battle",
      "@/features/alchemy/run-loop/battle/!(presentation)",
      "@/features/alchemy/run-loop/battle/!(presentation)/**",
      "**/features/alchemy/run-loop/battle/!(presentation)",
      "**/features/alchemy/run-loop/battle/!(presentation)/**",
      "../battle/!(presentation)",
      "../battle/!(presentation)/**",
      "../../battle/!(presentation)",
      "../../battle/!(presentation)/**",
    ],
    message: "Screens must not import battle orchestration. Use controller props and @/lib/battle types.",
  },
  {
    group: [
      "@/features/alchemy/run-loop/navigation",
      "@/features/alchemy/run-loop/navigation/*",
      "**/features/alchemy/run-loop/navigation/**",
      "../navigation",
      "../navigation/*",
      "../navigation/**",
      "../../navigation",
      "../../navigation/*",
      "../../navigation/**",
    ],
    message: "Screens must not import navigation flows. Wire handlers from app/screen-routes.",
  },
  {
    group: [
      "@/features/alchemy/run",
      "@/features/alchemy/run/*",
      "**/features/alchemy/run/**",
      "**/features/alchemy/run-loop/run/**",
      "**/features/alchemy/run-setup/run/**",
      "../run",
      "../run/*",
      "../run/**",
      "../../run",
      "../../run/*",
      "../../run/**",
    ],
    message: "Screens must not import run orchestration. Pass data via controller props.",
  },
];

export const SCREENS_NO_APP_ORCHESTRATION = importPattern(
  [
    "@/app/app-shell",
    "@/app/use-app-*",
    "@/app/use-alchemy-bootstrap",
    "@/app/use-card-inspection",
    "@/app/screen-routes",
    "@/app/screen-routes/*",
    "@/app/screen-routes/**",
    "@/app/app-overlays",
    "@/app/startup-bar-progress",
    "@/app/startup-loading-screen",
    "@/app/unsupported-save-version-screen",
    "@/app/battle-cluster",
    "@/app/loading-words",
    "**/app/app-shell",
    "**/app/screen-routes/**",
  ],
  "Screens must not import app-shell orchestration (bootstrap/autosave/navigation/routes/overlays). Leaf capability modules (@/app/escape-stack, @/app/screen-particle-config, app chrome context) stay allowed; wire everything else via route props.",
);

/** @type {ImportPattern[]} */
export const META_NO_RUN_LOOP = [
  {
    group: ["**/run-loop/**", "@/features/alchemy/run-loop/**"],
    message: "Meta layer must not import run-loop. Import phase screen barrels or shared/ only.",
  },
  {
    group: ["**/run-setup/**"],
    message: "Meta layer must not import run-setup.",
  },
];

export const RUN_SETUP_NO_RUN_LOOP = importPattern(
  ["**/run-loop/**", "@/features/alchemy/run-loop/**"],
  "run-setup must not import run-loop. Shared destination/campaign helpers live in shared/run-flow.",
);

export const RUN_LOOP_NO_RUN_SETUP = importPattern(
  ["**/run-setup/**", "@/features/alchemy/run-setup/**"],
  "run-loop must not import run-setup. Depend on shared/run-flow contracts or shell-composed deps.",
);

export const UI_NO_SESSION_STORES = importPattern(
  [
    "**/stores/**",
    "!**/stores/react/ui-store",
    "@/features/alchemy/shared/stores/**",
    "!@/features/alchemy/shared/stores/react/ui-store",
    "**/shared/storage",
    "**/shared/storage/**",
    "@/features/alchemy/shared/storage",
    "@/features/alchemy/shared/storage/**",
  ],
  "UI widgets receive data via props. Only ui-store is allowed for ephemeral hover/shimmer.",
);

export const BATTLE_NO_MATH_RANDOM = syntaxSelector(
  'MemberExpression[object.name="Math"]:matches([computed=false][property.name="random"], [computed=true][property.value="random"])',
  "Reference to Math.random is not allowed in the battle engine. Use getBattleRng(state) for seeded combat RNG; placeholderRng from @/lib/rng is only for UI-default battle snapshots.",
);

export const GAMEPLAY_NO_MATH_RANDOM = syntaxSelector(
  'MemberExpression[object.name="Math"]:matches([computed=false][property.name="random"], [computed=true][property.value="random"])',
  "Gameplay code must take a seeded rng instead of Math.random (persisted streams only). Armory crafting/dev-spawn randomness lives in meta screens by design — see Docs/RUN_STATE.md#run-randomness.",
);

export const BATTLE_NO_MATH_FLOOR = ["floor", "ceil", "trunc"].map((method) => ({
  selector: `CallExpression[callee.object.name="Math"]:matches([callee.computed=false][callee.property.name="${method}"], [callee.computed=true][callee.property.value="${method}"])`,
  message: `Use Math.round() instead of Math.${method}() in battle engine code.`,
}));

export const BATTLE_NO_DIRECT_RNG = [
  ["MemberExpression[property", "direct .rng access"],
  ["ObjectPattern Property[key", "destructuring .rng"],
].flatMap(([selector, operation]) =>
  ["name", "value"].map((property) => ({
    selector: `${selector}.${property}="rng"]`,
    message: `Use getBattleRng(state) instead of ${operation} in battle engine code.`,
  })),
);

/** @type {SyntaxSelector[]} */
export const AGGREGATE_NO_DIRECT_MUTATION = [
  {
    selector: 'MemberExpression[object.name="useGameplayStateStore"][property.name="getState"]',
    message:
      "Use capability ports (run-reads / run-session-write-port) + dispatchRunSessionCommand instead of useGameplayStateStore.getState() — see Docs/RUN_STATE.md#gameplay-command-boundary.",
  },
  {
    selector: 'MemberExpression[object.name="useGameplayStateStore"][property.name="setState"]',
    message:
      "Use dispatchRunSessionCommand + draft mutators instead of useGameplayStateStore.setState() — see Docs/RUN_STATE.md#gameplay-command-boundary.",
  },
];

/** @type {SyntaxSelector[]} */
export const CLASSNAME_NO_TEMPLATE = [
  {
    selector: 'JSXAttribute[name.name="className"] > JSXExpressionContainer > TemplateLiteral',
    message: "Use cn() from @/lib/utils for class names instead of template literals.",
  },
  {
    selector: 'JSXAttribute[name.name="className"] > JSXExpressionContainer > BinaryExpression[operator="+"]',
    message: "Use cn() from @/lib/utils for class names instead of string concatenation.",
  },
];

/** Direct @/assets/optimized imports bypass the generated barrel — use @/lib/game-data barrels instead. */
export const NO_DIRECT_ASSET_IMPORT = importPattern(
  ["@/assets/optimized", "@/assets/optimized/*", "**/assets/optimized/*"],
  "Import art via @/lib/game-data (e.g. difficultyArt/craftingArt/characterArt) instead of @/assets/optimized directly. The barrel is the canonical import surface.",
);

export const NO_NODE_TOOLING_IMPORTS = importPattern(
  ["@/app/playthrough", "@/app/playthrough/**", "**/app/playthrough", "**/app/playthrough/**"],
  "src/app/playthrough is Node-only headless tooling and must not be imported by shipping application code.",
);

export const NO_BALANCE_TOOLING_IMPORTS = importPattern(
  ["@/lib/balance", "@/lib/balance/**", "**/lib/balance", "**/lib/balance/**"],
  "src/lib/balance is simulation tooling and must not be imported by shipping application code.",
);

/** Playwright esbuild cannot parse .webp barrels — flag value imports only.
 * Keep in sync with the generated barrel and eager catalog URL registry.
 * Architecture tests guard drift (see tests/architecture/asset-loading-contract.test.ts).
 */
export const ASSET_BARREL_NO_VALUE_IMPORT_REASONS = {
  "@/lib/game-data": "its barrel re-exports .webp assets esbuild can't parse. Use `import type` or a safe deep import.",
  "@/lib/gear":
    "it re-exports crafting.ts which imports .webp assets esbuild can't parse. Use `import type` or a safe deep import.",
  "@/lib/game-data/assets": "it re-exports .webp assets esbuild can't parse. Use `import type` or a safe deep import.",
  "@/lib/game-data/assets.generated": "it contains .webp asset paths esbuild can't parse in test collection.",
  "@/lib/game-data/catalog-art": "it requires Vite asset transforms. Use `import type` instead.",
  "@/lib/gear/crafting":
    "it imports craftingArt (.webp) esbuild can't parse. Use `@/lib/gear/crafting-ids` for pure currency ids.",
  "@/lib/gear/definitions":
    "it may transitively pull gear art. Prefer `@/lib/gear/crafting-ids` or type-only imports in Playwright-collected files.",
};

export const ASSET_BARREL_NO_VALUE_IMPORT_SELECTORS = Object.entries(ASSET_BARREL_NO_VALUE_IMPORT_REASONS).map(
  ([source, reason]) => ({
    // A nonempty list of exclusively inline type specifiers is erased too.
    // Empty/side-effect imports and default/namespace/value specifiers still load assets.
    selector: `ImportDeclaration[source.value="${source}"]:not([importKind="type"]):matches([specifiers.length=0], :has(ImportSpecifier:not([importKind="type"])), :has(ImportDefaultSpecifier), :has(ImportNamespaceSpecifier))`,
    message: `Playwright-collected tests must not value-import ${source} — ${reason}`,
  }),
);

/** @type {SyntaxSelector[]} — all preview specs, including animation-focused ones. */
export const PREVIEW_NO_DEV_CONTROLS = [
  {
    selector: 'MemberExpression[property.name="skipCombatBtn"]',
    message:
      "Skip Combat is dev-only. Use winViaCombat(), playCardNamed(), or damage cards; CI e2e runs preview builds.",
  },
  {
    selector: 'CallExpression[callee.property.name="skipCombatToVictory"]',
    message: "skipCombatToVictory() is dev-only. Use winViaCombat() or playCardNamed() in preview-safe specs.",
  },
  {
    selector: 'Literal[value="Skip Combat"]',
    message: "Skip Combat is dev-only UI. Do not target it in e2e specs.",
  },
  {
    selector: 'Literal[value="Unlock All"]',
    message: "Unlock All is dev-only UI. Do not target it in e2e specs.",
  },
];

/** Banned creation of React contexts outside designated provider seams. */
export const NO_UNOWNED_CONTEXT_CREATION = [
  {
    selector: 'CallExpression[callee.name="createContext"]',
    message:
      "Do not create React Contexts here. Allowed providers are AppScreenChromeProvider and CardDescriptionProvider; pass controllers via route/shell props.",
  },
  {
    selector: 'CallExpression[callee.object.name="React"][callee.property.name="createContext"]',
    message:
      "Do not create React Contexts here. Allowed providers are AppScreenChromeProvider and CardDescriptionProvider; pass controllers via route/shell props.",
  },
  {
    selector: 'ImportDeclaration[source.value="react"] ImportSpecifier[imported.name="createContext"]',
    message:
      "Do not create React Contexts here. Allowed providers are AppScreenChromeProvider and CardDescriptionProvider; pass controllers via route/shell props.",
  },
];

/** Screens and UI modules are statically imported — no React.lazy() code splitting. */
export const NO_REACT_LAZY = [
  {
    selector: 'ImportDeclaration[source.value="react"] ImportSpecifier[imported.name="lazy"]',
    message: "Do not use React.lazy(). All screens and game modules must be loaded statically upfront.",
  },
  {
    selector:
      'MemberExpression[object.name="React"]:matches([computed=false][property.name="lazy"], [computed=true][property.value="lazy"])',
    message: "Do not use React.lazy(). All screens and game modules must be loaded statically upfront.",
  },
];

/** Preserve CSS hover/press scaling; do not add parallel Motion hover/tap scaling. */
export const NO_MOTION_HOVER_TAP = [
  {
    selector: 'JSXAttribute[name.name="whileHover"]',
    message: "Preserve surface-specific CSS scaling; do not add parallel Motion whileHover scaling.",
  },
  {
    selector: 'JSXAttribute[name.name="whileTap"]',
    message: "Preserve shared CSS active: feedback; do not add parallel Motion whileTap scaling.",
  },
];

/** Media elements belong to src/lib/audio/; UI requests semantic sounds via @/lib/audio. */
export const NO_UNOWNED_AUDIO_ELEMENT = [
  {
    selector: 'NewExpression[callee.name="Audio"]',
    message: "Do not construct Audio elements outside src/lib/audio/. Request semantic sounds via @/lib/audio.",
  },
  {
    selector: 'JSXOpeningElement[name.name="audio"]',
    message: "Do not render <audio> elements outside src/lib/audio/. Request semantic sounds via @/lib/audio.",
  },
];

/** Layout uses CSS viewport dimensions, never devicePixelRatio. */
export const NO_DEVICE_PIXEL_RATIO = [
  {
    selector: 'Identifier[name="devicePixelRatio"]',
    message: "Use CSS viewport dimensions, never devicePixelRatio, for layout.",
  },
  {
    selector: 'MemberExpression[computed=true][property.value="devicePixelRatio"]',
    message: "Use CSS viewport dimensions, never devicePixelRatio, for layout.",
  },
];

/** UI formatting must pass the active locale explicitly. */
export const REQUIRE_EXPLICIT_LOCALE = [
  {
    selector: 'CallExpression[callee.name="formatLargeAmount"][arguments.length<2]',
    message: "Pass i18n.locale explicitly to formatLargeAmount(amount, i18n.locale).",
  },
  {
    selector: 'CallExpression[callee.property.name="toLocaleString"][arguments.length=0]',
    message: "Pass the active locale explicitly to .toLocaleString(locale) in UI code.",
  },
];
