const path = require("node:path");
const { readdirSync } = require("node:fs");

const TARGET_PLATFORMS = Object.freeze({ win: "win32", linux: "linux", mac: "darwin" });

function targetPlatform(target) {
  if (typeof target !== "string" || !Object.hasOwn(TARGET_PLATFORMS, target))
    throw new Error(`Unsupported desktop target: ${target}`);
  return TARGET_PLATFORMS[target];
}

function unpackedDirectoryName(target) {
  targetPlatform(target);
  return `${target}-unpacked`;
}

function assertSupportedTargets(targets) {
  if (!Array.isArray(targets) || targets.length === 0) {
    throw new Error("Desktop packaging requires a non-empty target list in steam/platforms.json.");
  }
  for (const target of targets) targetPlatform(target);
}

function targetFromUnpackedName(name) {
  const target = Object.keys(TARGET_PLATFORMS).find((key) => name.startsWith(key));
  if (!target) throw new Error(`Unsupported unpacked directory name: ${name}`);
  return target;
}

function resolveUnpackedDirectory(outputRoot, { target } = {}) {
  if (target) targetPlatform(target);
  const entries = readdirSync(outputRoot, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.endsWith("-unpacked"))
    .filter((entry) => !target || entry.name.startsWith(`${target}-`));
  if (entries.length === 0) {
    throw new Error(
      target
        ? `No unpacked Electron application for target ${target} was found under ${outputRoot}.`
        : `No unpacked Electron application was found under ${outputRoot}. Specify a target when multiple artifacts exist.`,
    );
  }
  if (entries.length > 1) {
    throw new Error(
      `Multiple unpacked Electron applications found under ${outputRoot}: ${entries.map(({ name }) => name).join(", ")}. Specify DESKTOP_TARGET.`,
    );
  }
  return path.join(outputRoot, entries[0].name);
}

function executablePath(appDirectory, target, { productFilename = "Alchemy", linuxExecutableName = "alchemy" } = {}) {
  if (target === "win") return path.join(appDirectory, `${productFilename}.exe`);
  if (target === "mac") return path.join(appDirectory, `${productFilename}.app`, "Contents", "MacOS", productFilename);
  if (target === "linux") return path.join(appDirectory, linuxExecutableName);
  throw new Error(`Unsupported desktop target: ${target}`);
}

function executablePathForPackContext(context) {
  const platform = context.electronPlatformName ?? context.packager.platform.nodeName;
  const productFilename = context.packager.appInfo.productFilename;
  if (platform === "win32") return executablePath(context.appOutDir, "win", { productFilename });
  if (platform === "darwin") return executablePath(context.appOutDir, "mac", { productFilename });
  if (platform === "linux") {
    const linuxExecutableName = context.packager.executableName;
    if (!linuxExecutableName) throw new Error("Linux desktop packaging context is missing executableName.");
    return executablePath(context.appOutDir, "linux", { productFilename, linuxExecutableName });
  }
  throw new Error(`Unsupported Electron platform: ${platform}`);
}

function browserSnapshotDirectories(appDirectory, target, { productFilename = "Alchemy" } = {}) {
  if (target === "mac") {
    return [
      path.join(
        appDirectory,
        `${productFilename}.app`,
        "Contents",
        "Frameworks",
        "Electron Framework.framework",
        "Versions",
        "A",
        "Resources",
      ),
    ];
  }
  targetPlatform(target);
  return [appDirectory];
}

module.exports = {
  assertSupportedTargets,
  browserSnapshotDirectories,
  executablePath,
  executablePathForPackContext,
  resolveUnpackedDirectory,
  targetFromUnpackedName,
  targetPlatform,
  unpackedDirectoryName,
};
