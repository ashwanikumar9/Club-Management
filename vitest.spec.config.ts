import { defineConfig } from "vitest/config";

/**
 * Specification suite for work that is not built yet.
 *
 * `npm test` (vitest's default config) still runs only the 125 passing unit tests under `src/`, so the
 * green suite stays green. This config runs the red suite under `spec/`, one file per requirement group
 * from the requirements document. A file fails to import until its module exists: that is the signal to
 * build it, not a broken test.
 *
 *   npx vitest run --config vitest.spec.config.ts            # all of it
 *   npx vitest run --config vitest.spec.config.ts spec/offline   # one requirement group
 */
export default defineConfig({
  test: {
    include: ["spec/**/*.spec.ts"],
    environment: "node",
  },
  resolve: {
    alias: { "@": new URL("./src/", import.meta.url).pathname },
  },
});
