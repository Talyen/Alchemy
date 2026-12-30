import { createCleanup } from "@/lib/cleanup";
import { builtinEnvironments, type Environment } from "vitest/runtime";

// Captured before any test can install fake timers.
const realSetImmediate = globalThis.setImmediate;
const TEARDOWN_DRAIN_TURNS = 10;

/**
 * React schedules renders and passive effects with setImmediate, and those
 * callbacks read `window`. Run what is already queued (including follow-up work)
 * while the DOM still exists, so it cannot fail the whole run after teardown.
 */
async function drainScheduledWork() {
  for (let turn = 0; turn < TEARDOWN_DRAIN_TURNS; turn += 1) {
    await new Promise<void>((resolve) => {
      realSetImmediate(resolve);
    });
  }
}

export default {
  ...builtinEnvironments.jsdom,
  async setup(global, options) {
    const storageDescriptors = new Map<string, PropertyDescriptor>();
    const restoreStorage = () => {
      for (const [key, descriptor] of storageDescriptors) Object.defineProperty(global, key, descriptor);
    };
    try {
      // Node's optional storage getters can throw or shadow the browser's storage.
      // Remove them before Vitest decides which JSDOM globals it needs to install.
      for (const key of ["localStorage", "sessionStorage"]) {
        const descriptor = Object.getOwnPropertyDescriptor(global, key);
        if (descriptor) {
          storageDescriptors.set(key, descriptor);
          delete global[key];
        }
      }
      const environment = await builtinEnvironments.jsdom.setup(global, options);
      return {
        async teardown(global) {
          using _scopeCleanup = createCleanup(() => restoreStorage());

          await drainScheduledWork();
          await environment.teardown(global);
        },
      };
    } catch (error) {
      restoreStorage();
      throw error;
    }
  },
} satisfies Environment;
