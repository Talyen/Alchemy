import fs from "node:fs";
import path from "node:path";
import { createServer } from "vite";

export async function startCaptureServer(root) {
  const dependencies = Object.keys(
    JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")).dependencies,
  ).filter((name) => !["@sentry/electron", "steamworks.js"].includes(name));
  const server = await createServer({
    root,
    define: { "import.meta.env.DEV": "false" },
    cacheDir: path.join(root, "scratch/trailer-vite-cache"),
    // A recording is pinned to its starting source. File changes and lazy
    // dependency optimization must not hot-reload an in-progress encounter.
    server: { host: "127.0.0.1", port: 0, strictPort: true, open: false, hmr: false, watch: null },
    optimizeDeps: {
      noDiscovery: true,
      include: [...dependencies, "react-dom/client", "react/jsx-runtime", "react/jsx-dev-runtime", "motion/react"],
    },
    logLevel: "warn",
  });
  try {
    await server.listen();
    // Prepare the eager client graph before navigation starts its timeout.
    // SSR staging warms a separate graph and leaves the first browser boot cold.
    await Promise.all([server.warmupRequest("/src/startup.ts"), server.warmupRequest("/src/main.tsx")]);
    await server.environments.client.waitForRequestsIdle();
    return server;
  } catch (error) {
    await server.close();
    throw error;
  }
}

export async function closeCaptureSession(browser, server) {
  try {
    await browser?.close();
  } finally {
    await server?.close();
  }
}
