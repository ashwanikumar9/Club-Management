import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a production build running in prototype mode.
 *
 * Prototype mode (no Supabase environment variables) is deliberate: the tests then touch no network at
 * all, so they are deterministic, they never write into a real database, and they run anywhere. What
 * they cannot cover is live sync between two devices, which needs a real backend and real phones.
 *
 * A production build rather than `next dev`, because the dev overlay injects its own buttons into the
 * page and they collide with role-based selectors.
 */
export default defineConfig({
  testDir: "./e2e",
  outputDir: "./artifacts/test-results",
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"], ["html", { outputFolder: "./artifacts/playwright-report", open: "never" }]],
  use: {
    baseURL: "http://localhost:3124",
    trace: "retain-on-failure",
    video: "off",
    ...devices["Pixel 7"],
  },
  webServer: {
    command: "npx next start -p 3124",
    url: "http://localhost:3124",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
