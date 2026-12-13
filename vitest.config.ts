import { defineConfig } from "vitest/config";

/**
 * The green suite: pure-logic unit tests that must always pass.
 * The red specification suite lives in `vitest.spec.config.ts` and is run separately.
 */
export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
  resolve: {
    alias: { "@": new URL("./src/", import.meta.url).pathname },
  },
});
