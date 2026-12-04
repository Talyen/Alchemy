import { readRuntimeAsset } from "../../scripts/localization/runtime-asset.mjs";
import type { PackedCatalogs } from "../../src/lib/localization/catalog-format.mjs";

export const bundledCatalogs: PackedCatalogs = JSON.parse(readRuntimeAsset().toString("utf8"));
