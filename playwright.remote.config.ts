import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests against a real Supabase database.
 *
 * The ordinary suite runs in prototype mode on browser storage: deterministic, offline, and unable to
 * see anything that only goes wrong once a real database, real row-level security and a real auth
 * session are in play. That is a large blind spot — remote mode is what is actually deployed. This
 * config runs the same kind of UI tests against the test project, on a separate port so the two
 * suites can coexist.
 *
 * It is deliberately not part of `npm run e2e`: it needs credentials and writes real rows.
 */
export default defineConfig({
  testDir: "./e2e-remote",
  outputDir: "./artifacts/test-results-remote",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: "http://localhost:3125",
    trace: "retain-on-failure",
    video: "off",
    ...devices["Pixel 7"],
  },
  webServer: {
    command: "npx next start -p 3125",
    url: "http://localhost:3125",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
