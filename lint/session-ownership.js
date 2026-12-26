import path from "node:path";

// These are shipping application adapters, even where they live beside a feature.
export const APPLICATION_SESSION_ADAPTERS = Object.freeze([
  "src/App.tsx",
  "src/app/use-dev-shortcuts.ts",
  "src/app/use-app-navigation.ts",
  "src/app/use-card-inspection.ts",
  "src/app/use-app-effects.ts",
  "src/app/use-alchemy-bootstrap.ts",
  "src/app/save-write-notice.tsx",
  "src/app/use-app-save-state.ts",
  "src/app/battle-presentation.ts",
  "src/features/alchemy/shared/stores/react/gameplay-state-store.ts",
  "src/features/alchemy/shared/stores/react/settings-store.ts",
  "src/features/alchemy/shared/stores/react/use-run-screen-data.ts",
]);

const OWNED_SESSION_TYPES = new Set(["GameSession", "BattlePresentationStore"]);

function isOwnedSessionType(type, names) {
  if (!type) return false;
  if (type.type === "TSTypeReference") {
    return type.typeName.type === "Identifier"
      ? names.has(type.typeName.name)
      : OWNED_SESSION_TYPES.has(type.typeName.right.name);
  }
  if (type.type === "TSImportType") return OWNED_SESSION_TYPES.has(type.qualifier?.name);
  if (type.type === "TSUnionType") return type.types.some((entry) => isOwnedSessionType(entry, names));
  return false;
}

export const sessionOwnership = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      application:
        "Application singletons belong to shipping adapters. Pass a bound session capability or presentation store explicitly.",
      required:
        "GameSession and BattlePresentationStore parameters must be required and have no fallback. Bind them at composition.",
    },
  },
  create(context) {
    const file = path.relative(context.cwd, context.filename).replaceAll("\\", "/");
    const applicationAdapter = APPLICATION_SESSION_ADAPTERS.includes(file);
    const names = new Set(OWNED_SESSION_TYPES);
    function checkParameters(node) {
      for (const parameter of node.params ?? []) {
        const binding = parameter.type === "AssignmentPattern" ? parameter.left : parameter;
        if (
          isOwnedSessionType(binding.typeAnnotation?.typeAnnotation, names) &&
          (binding.optional || parameter.type === "AssignmentPattern")
        ) {
          context.report({ node: parameter, messageId: "required" });
        }
      }
    }
    function checkImport(node) {
      if (
        !applicationAdapter &&
        /(?:^|\/)(?:application-session|battle-presentation)(?:\.[jt]sx?)?$/.test(node.source.value)
      ) {
        context.report({ node, messageId: "application" });
      }
    }
    return {
      ImportDeclaration(node) {
        checkImport(node);
        for (const specifier of node.specifiers) {
          if (specifier.type === "ImportSpecifier" && OWNED_SESSION_TYPES.has(specifier.imported.name))
            names.add(specifier.local.name);
        }
      },
      ExportNamedDeclaration(node) {
        if (node.source) checkImport(node);
      },
      ExportAllDeclaration: checkImport,
      ImportExpression(node) {
        if (node.source.type === "Literal") checkImport(node);
      },
      FunctionDeclaration: checkParameters,
      FunctionExpression: checkParameters,
      ArrowFunctionExpression: checkParameters,
      TSFunctionType: checkParameters,
      TSMethodSignature: checkParameters,
    };
  },
};
