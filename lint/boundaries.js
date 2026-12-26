import {
  BARREL_PATTERNS,
  BATTLE_NO_FEATURES,
  BATTLE_NO_FRAMEWORK_PATHS,
  DOMAIN_STORE_PATTERNS,
  GAME_DATA_NO_BATTLE,
  GAMEPLAY_NO_UNSAFE_RANDOM_PICK,
  layerImportsWithPaths,
  LIB_BARREL_PATTERNS,
  LIB_NO_FEATURES,
  LIB_NO_FRAMEWORK_PATHS,
  META_NO_RUN_LOOP,
  NO_BALANCE_TOOLING_IMPORTS,
  NO_DIRECT_ASSET_IMPORT,
  NO_DIRECT_SAVE_DATA_SCHEMA,
  NO_NODE_TOOLING_IMPORTS,
  NO_PLACEHOLDER_RNG,
  ORCHESTRATION_NO_SCREENS,
  RUN_LOOP_NO_RUN_SETUP,
  RUN_SETUP_NO_RUN_LOOP,
  SCREENS_NO_APP_ORCHESTRATION,
  SCREENS_NO_ORCHESTRATION,
  UI_NO_SESSION_STORES,
  WRITE_PORT_PATTERNS,
} from "./fragments.js";

const ROOM_INITIALIZATION_ONLY = [
  {
    group: ["**/room-visit-initialization"],
    message:
      "Only room-entry-commands may initialize visits. Screens and retained capabilities consume committed visits.",
  },
];
const SOURCE_IMPORT_PATTERNS = [
  BARREL_PATTERNS,
  DOMAIN_STORE_PATTERNS,
  WRITE_PORT_PATTERNS,
  NO_DIRECT_ASSET_IMPORT,
  ROOM_INITIALIZATION_ONLY,
  NO_NODE_TOOLING_IMPORTS,
  NO_BALANCE_TOOLING_IMPORTS,
];

const SOURCE_IMPORT_PATHS = [...NO_PLACEHOLDER_RNG, ...NO_DIRECT_SAVE_DATA_SCHEMA];

// Each effective scope composes its full policy once. Path-scoped rules replace,
// rather than merge, so no scope relies on an earlier block's restrictions.
function scope(files, patterns = SOURCE_IMPORT_PATTERNS, paths = SOURCE_IMPORT_PATHS, ignores = []) {
  return {
    files,
    ...(ignores.length ? { excludeFiles: ignores } : {}),

    rules: { "no-restricted-imports": layerImportsWithPaths(paths, ...patterns) },
  };
}

export function cruiserPathFromGroups(groups) {
  const alias = groups.find((group) => group.startsWith("@/"));
  if (alias) return `^src/${alias.replace(/^@\//, "").replace(/\/\*\*$/, "")}/`;
  const deepGroup = groups.find((group) => group.startsWith("**/")) ?? groups.at(-1);
  if (!deepGroup) return "^src/features/alchemy/";
  const deep = deepGroup
    .replace(/^\*\*\//, "")
    .replace(/\/\*\*$/, "")
    .replace(/^src\/features\/alchemy\/?/, "");
  return `^src/features/alchemy/${deep}/`;
}

export { GAME_DATA_NO_BATTLE, LIB_NO_FEATURES, META_NO_RUN_LOOP, RUN_LOOP_NO_RUN_SETUP, RUN_SETUP_NO_RUN_LOOP };

const COMMAND_ONLY = [
  {
    group: ["**/run-session-write-port", "**/run-session-command", "**/stores/commands/write/**"],
    message: "Presentation and flow adapters call intent-level commands; draft mutation belongs to command owners.",
  },
];
const libPatterns = [
  LIB_BARREL_PATTERNS,
  LIB_NO_FEATURES,
  DOMAIN_STORE_PATTERNS,
  WRITE_PORT_PATTERNS,
  NO_DIRECT_ASSET_IMPORT,
  NO_NODE_TOOLING_IMPORTS,
  NO_BALANCE_TOOLING_IMPORTS,
];
const balanceLibPatterns = libPatterns.filter((patterns) => patterns !== NO_BALANCE_TOOLING_IMPORTS);
const playthroughPatterns = SOURCE_IMPORT_PATTERNS.filter(
  (patterns) => patterns !== NO_NODE_TOOLING_IMPORTS && patterns !== NO_BALANCE_TOOLING_IMPORTS,
);
const catalogPatterns = [
  [{ group: ["@/lib/game-data/*"], message: "Import from @/lib/game-data (barrel) instead of deep paths." }],
  GAME_DATA_NO_BATTLE,
  LIB_NO_FEATURES,
  DOMAIN_STORE_PATTERNS,
  WRITE_PORT_PATTERNS,
  NO_NODE_TOOLING_IMPORTS,
  NO_BALANCE_TOOLING_IMPORTS,
];
const battlePatterns = [
  [{ group: ["@/lib/battle/*"], message: "Import from @/lib/battle (barrel) instead of deep paths." }],
  BATTLE_NO_FEATURES,
  DOMAIN_STORE_PATTERNS,
  WRITE_PORT_PATTERNS,
  NO_DIRECT_ASSET_IMPORT,
  NO_NODE_TOOLING_IMPORTS,
  NO_BALANCE_TOOLING_IMPORTS,
];

export const BOUNDARY_CONFIGS = [
  scope(["src/**/*.{ts,tsx}"], SOURCE_IMPORT_PATTERNS, SOURCE_IMPORT_PATHS, [
    "src/features/alchemy/shared/stores/**",
    "src/lib/game-data/assets.generated.ts",
  ]),
  scope(
    ["src/features/alchemy/shared/stores/**/*.{ts,tsx}"],
    [BARREL_PATTERNS, ROOM_INITIALIZATION_ONLY],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK],
  ),
  scope(
    [
      "src/features/alchemy/shared/stores/session/**/*.{ts,tsx}",
      "src/features/alchemy/shared/stores/commands/**/*.{ts,tsx}",
      "src/features/alchemy/shared/stores/persistence/**/*.{ts,tsx}",
    ],
    [
      BARREL_PATTERNS,
      ROOM_INITIALIZATION_ONLY,
      [
        {
          group: ["@/features/alchemy/shared/stores/react/**", "**/react/**", "react/**", "react-dom/**"],
          message: "Session, commands, and codecs must remain independent of React adapters.",
        },
      ],
    ],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK, ...LIB_NO_FRAMEWORK_PATHS],
  ),
  scope(
    ["src/features/alchemy/shared/stores/persistence/**/*.{ts,tsx}"],
    [
      BARREL_PATTERNS,
      ROOM_INITIALIZATION_ONLY,
      [
        {
          group: ["@/features/alchemy/shared/stores/react/**", "**/react/**", "react/**", "react-dom/**"],
          message: "Session, commands, and codecs must remain independent of React adapters.",
        },
        {
          group: [
            "@/features/alchemy/shared/storage",
            "@/features/alchemy/shared/storage/**",
            "**/shared/storage",
            "**/shared/storage/**",
          ],
          message: "Persistence codecs must not import shared/storage transport.",
        },
      ],
    ],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK, ...LIB_NO_FRAMEWORK_PATHS],
  ),
  // Bootstrap hydrates all codecs atomically. Only raw dispatch is exempt;
  // the aggregate, write internals, and other source restrictions still apply.
  scope(
    ["src/features/alchemy/shared/storage/persistence.ts"],
    SOURCE_IMPORT_PATTERNS.map((patterns) =>
      patterns === DOMAIN_STORE_PATTERNS ? DOMAIN_STORE_PATTERNS.slice(0, 1) : patterns,
    ),
  ),
  // Save candidate evaluation and defaults are the sanctioned SaveDataSchema owners.
  scope(
    ["src/features/alchemy/shared/storage/save-candidates.ts", "src/features/alchemy/shared/storage/defaults.ts"],
    SOURCE_IMPORT_PATTERNS,
    NO_PLACEHOLDER_RNG,
  ),
  // Save transport adapters can reach their owning runtime, but not raw drafts.
  scope(
    ["src/features/alchemy/shared/storage/io.ts", "src/app/application-session.ts"],
    SOURCE_IMPORT_PATTERNS.map((patterns) =>
      patterns === DOMAIN_STORE_PATTERNS
        ? DOMAIN_STORE_PATTERNS.map((pattern) => ({
            ...pattern,
            group: pattern.group.filter((group) => group !== "**/session-runtime"),
          }))
        : patterns,
    ),
  ),
  scope(["src/lib/**/*.{ts,tsx}"], libPatterns, [
    ...SOURCE_IMPORT_PATHS,
    ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK,
    ...LIB_NO_FRAMEWORK_PATHS,
  ]),
  scope(["src/lib/audio/**/*.{ts,tsx}", "src/lib/animation/**/*.{ts,tsx}"], libPatterns, [
    ...SOURCE_IMPORT_PATHS,
    ...LIB_NO_FRAMEWORK_PATHS,
  ]),
  scope(["src/lib/rng/**/*.{ts,tsx}"], libPatterns, [...NO_DIRECT_SAVE_DATA_SCHEMA, ...LIB_NO_FRAMEWORK_PATHS]),
  scope(["src/lib/validation/**/*.{ts,tsx}"], libPatterns, [
    ...NO_PLACEHOLDER_RNG,
    ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK,
    ...LIB_NO_FRAMEWORK_PATHS,
  ]),
  scope(
    ["src/lib/active-run-session/**/*.{ts,tsx}"],
    [
      ...libPatterns,
      [
        {
          group: ["@/lib/validation", "@/lib/validation/**", "**/validation", "**/validation/**"],
          message:
            "Run domain contracts must not depend on save validation. Parse and recover saves in lib/validation.",
        },
        {
          group: [
            "@/lib/platform-save-backend",
            "**/platform-save-backend",
            "@/lib/storage-environment",
            "**/storage-environment",
          ],
          message: "Run domain contracts must not depend on save transport modules.",
        },
      ],
    ],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK, ...LIB_NO_FRAMEWORK_PATHS],
  ),
  scope(["src/lib/balance/**/*.ts"], balanceLibPatterns, [
    ...SOURCE_IMPORT_PATHS,
    ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK,
    ...LIB_NO_FRAMEWORK_PATHS,
    {
      name: "@/lib/battle",
      importNames: [
        "createBattleStartState",
        "createBattleState",
        "drawOpeningHand",
        "endPlayerTurn",
        "processCompanionTurnStart",
      ],
      message:
        "Balance policies select actions; use resolveBattleStart and resolveBattleAction for battle lifecycle rules.",
    },
  ]),
  scope(
    ["src/lib/game-data/**/*.{ts,tsx}"],
    [...catalogPatterns, NO_DIRECT_ASSET_IMPORT],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK, ...LIB_NO_FRAMEWORK_PATHS],
  ),
  scope(["src/lib/battle/**/*.{ts,tsx}"], battlePatterns, [...SOURCE_IMPORT_PATHS, ...BATTLE_NO_FRAMEWORK_PATHS]),
  scope(["src/lib/battle/battle-setup-defaults.ts"], battlePatterns, [
    ...NO_DIRECT_SAVE_DATA_SCHEMA,
    ...BATTLE_NO_FRAMEWORK_PATHS,
  ]),
  scope(
    ["src/lib/battle/card-damage-inspection.ts"],
    [
      ...battlePatterns,
      [
        {
          group: [
            "./*",
            "!./card-play",
            "!./companion",
            "!./battle-snapshot",
            "!./enemy-turn-attack",
            "!./enemy-description",
            "!./inspection-outcomes",
            "!./resolution-observer",
            "!./card-description-projection",
            "!./types",
          ],
          message:
            "Inspection observes production card, Companion and enemy actions; combat rules belong to their execution owners.",
        },
      ],
    ],
    BATTLE_NO_FRAMEWORK_PATHS,
  ),
  scope(
    ["src/lib/battle/card-description-projection.ts"],
    [
      ...battlePatterns,
      [
        {
          group: ["./*"],
          message: "Description projection formats observed values; it does not calculate combat rules.",
        },
      ],
    ],
    BATTLE_NO_FRAMEWORK_PATHS,
  ),
  scope(
    ["src/lib/battle/inspection-outcomes.ts"],
    [
      ...battlePatterns,
      [
        {
          group: ["./*", "!./resolution-observer"],
          message: "The inspection collector tracks alternatives, never combat rules or effect dispatch.",
        },
      ],
    ],
    BATTLE_NO_FRAMEWORK_PATHS,
  ),
  scope(
    ["src/features/alchemy/run-setup/**/*.{ts,tsx}"],
    [...SOURCE_IMPORT_PATTERNS, RUN_SETUP_NO_RUN_LOOP],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK],
  ),
  scope(
    ["src/features/alchemy/run-setup/screens/**/*.{ts,tsx}"],
    [...SOURCE_IMPORT_PATTERNS, RUN_SETUP_NO_RUN_LOOP, SCREENS_NO_ORCHESTRATION, SCREENS_NO_APP_ORCHESTRATION],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK],
  ),
  scope(["src/features/alchemy/shared/run-flow/**/*.{ts,tsx}"], SOURCE_IMPORT_PATTERNS, [
    ...SOURCE_IMPORT_PATHS,
    ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK,
  ]),
  scope(["src/features/alchemy/run-loop/**/*.{ts,tsx}"], [...SOURCE_IMPORT_PATTERNS, RUN_LOOP_NO_RUN_SETUP]),
  scope(
    [
      "src/features/alchemy/run-loop/navigation/**/*.{ts,tsx}",
      "src/features/alchemy/run-loop/run/**/*.{ts,tsx}",
      "src/features/alchemy/run-loop/shop/**/*.{ts,tsx}",
    ],
    [...SOURCE_IMPORT_PATTERNS, RUN_LOOP_NO_RUN_SETUP],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK],
  ),
  scope(
    ["src/features/alchemy/run-loop/run/room-entry-commands.ts"],
    [...SOURCE_IMPORT_PATTERNS.filter((patterns) => patterns !== ROOM_INITIALIZATION_ONLY), RUN_LOOP_NO_RUN_SETUP],
    [...SOURCE_IMPORT_PATHS, ...GAMEPLAY_NO_UNSAFE_RANDOM_PICK],
  ),
  scope(
    ["src/features/alchemy/run-loop/screens/**/*.{ts,tsx}"],
    [...SOURCE_IMPORT_PATTERNS, RUN_LOOP_NO_RUN_SETUP, SCREENS_NO_ORCHESTRATION, SCREENS_NO_APP_ORCHESTRATION],
  ),
  scope(
    ["src/features/alchemy/run-loop/battle/**/*.{ts,tsx}", "src/features/alchemy/run-loop/navigation/**/*.{ts,tsx}"],
    [...SOURCE_IMPORT_PATTERNS, ORCHESTRATION_NO_SCREENS, RUN_LOOP_NO_RUN_SETUP],
  ),
  scope(["src/features/alchemy/meta/**/*.{ts,tsx}"], [...SOURCE_IMPORT_PATTERNS, META_NO_RUN_LOOP]),
  scope(
    ["src/features/alchemy/meta/screens/**/*.{ts,tsx}"],
    [...SOURCE_IMPORT_PATTERNS, META_NO_RUN_LOOP, SCREENS_NO_ORCHESTRATION, SCREENS_NO_APP_ORCHESTRATION],
  ),
  scope(["src/lib/game-data/assets.generated.ts"], catalogPatterns, LIB_NO_FRAMEWORK_PATHS),
  scope(
    ["src/features/alchemy/shared/config/index.ts"],
    [
      ...SOURCE_IMPORT_PATTERNS,
      [
        {
          group: ["./game-data-catalog", "**/game-data-catalog", "@/lib/game-data", "@/lib/game-data/**"],
          message:
            "shared/config/index.ts is a token-only barrel; keep game-data-catalog off it so layout imports stay catalog-free.",
        },
      ],
    ],
  ),
  scope(["src/app/playthrough/**/*.{ts,tsx}"], [...playthroughPatterns, COMMAND_ONLY], SOURCE_IMPORT_PATHS, [
    "src/app/playthrough/career.ts",
  ]),
  scope(["src/app/playthrough/career.ts"], playthroughPatterns),
  scope(["src/features/alchemy/shell/**/*.{ts,tsx}"], [...SOURCE_IMPORT_PATTERNS, COMMAND_ONLY]),
  scope(
    [
      "src/features/alchemy/run-loop/run/run-flow-*.ts",
      "src/features/alchemy/run-loop/run/wildwood-gauntlet-flow.ts",
      "src/features/alchemy/run-loop/navigation/mystery-event-navigation.ts",
      "src/features/alchemy/run-loop/navigation/corruption-flow.ts",
      "src/features/alchemy/run-loop/battle/**/*.{ts,tsx}",
    ],
    [...SOURCE_IMPORT_PATTERNS, ORCHESTRATION_NO_SCREENS, RUN_LOOP_NO_RUN_SETUP, COMMAND_ONLY],
  ),
  {
    files: ["src/components/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": layerImportsWithPaths(
        SOURCE_IMPORT_PATHS,
        LIB_NO_FEATURES,
        ...SOURCE_IMPORT_PATTERNS,
        UI_NO_SESSION_STORES,
      ),
      "react/only-export-components": ["error", { allowConstantExport: true }],
    },
  },
  {
    files: ["src/features/alchemy/shared/ui/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": layerImportsWithPaths(
        SOURCE_IMPORT_PATHS,
        ...SOURCE_IMPORT_PATTERNS,
        UI_NO_SESSION_STORES,
      ),
      "react/only-export-components": ["error", { allowConstantExport: true }],
    },
  },
  {
    files: ["src/app/screen-routes/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": layerImportsWithPaths(
        [
          ...SOURCE_IMPORT_PATHS,
          {
            name: "react",
            importNames: ["lazy"],
            message: "Do not use React.lazy on route screens. All screen routes must be loaded statically upfront.",
          },
        ],
        ...SOURCE_IMPORT_PATTERNS,
        COMMAND_ONLY,
      ),
      "no-restricted-properties": [
        "error",
        {
          object: "React",
          property: "lazy",
          message: "Do not use React.lazy on route screens. All screen routes must be loaded statically upfront.",
        },
      ],
    },
  },
];
