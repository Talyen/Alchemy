import { afterEach, vi } from "vitest";

// Testing Library registers its own unmount-after-each only when it finds this global.
// Exposing it keeps trees from leaking between tests without loading React in every DOM file.
Object.assign(globalThis, { afterEach });

Object.defineProperty(HTMLMediaElement.prototype, "play", {
  configurable: true,
  value: vi.fn(() => Promise.resolve()),
});

Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
  configurable: true,
  value: vi.fn(() => null),
});
