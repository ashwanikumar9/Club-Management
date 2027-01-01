import { defineConfig, devices } from "@playwright/test";

/**
 * Read-only checks against production.
 *
 * A separate config from the remote one, and a separate directory, so a writing journey cannot be
 * pointed at production by accident — which is the one mistake here that would put fabricated
 * matches into real players' records.
 */
export default defineConfig({
  testDir: "./e2e-prod",
  outputDir: "./artifacts/test-results-prod",
  timeout: 90_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.PROD_URL ?? "https://club-management-flax.vercel.app",
    trace: "retain-on-failure",
    video: "off",
    ...devices["Pixel 7"],
  },
});
