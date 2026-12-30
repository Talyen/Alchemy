import { createRequire } from "node:module";

// Resolve the SDK's own client so an option it renames or ignores fails here,
// instead of passing because a mocked init received it.
const requireFromSdk = createRequire(createRequire(import.meta.url).resolve("@sentry/electron/renderer"));
interface SentryClient {
  getDataCollectionOptions: () => Record<string, unknown>;
}
const { BrowserClient } = requireFromSdk("@sentry/browser") as {
  BrowserClient: new (options: Record<string, unknown>) => SentryClient;
};

/** The collection settings Sentry actually applies for the given init options. */
export function resolveDataCollection(options: Record<string, unknown>): Record<string, unknown> {
  return new BrowserClient({
    ...options,
    dsn: undefined,
    integrations: [],
    stackParser: () => [],
    transport: () => ({ send: async () => ({}), flush: async () => true }),
  }).getDataCollectionOptions();
}

export const PRIVATE_DATA_COLLECTION = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  stackFrameVariables: false,
};
