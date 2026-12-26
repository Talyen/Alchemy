import { expect, it } from "vitest";
import { CURRENT_GAME_BUILD_VERSION } from "@/lib/validation";
import { readText } from "./helpers";

it("keeps the saved build version aligned with package.json", () => {
  const pkg = JSON.parse(readText("package.json")) as { version: string; engines: { node: string } };
  expect(CURRENT_GAME_BUILD_VERSION).toBe(pkg.version);
});

it("keeps .node-version aligned with package.json engines.node major version", () => {
  const pkg = JSON.parse(readText("package.json")) as { engines: { node: string } };
  const nodeVersion = readText(".node-version").trim();
  const engineMajor = pkg.engines.node.match(/(\d+)/)?.[1];
  expect(nodeVersion).toBe(engineMajor);
});
