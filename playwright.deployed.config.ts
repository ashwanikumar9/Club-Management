import { defineConfig, devices } from "@playwright/test";

/**
 * The same remote journeys, run against the deployed site rather than a local server.
 *
 * Local `next start` and Vercel are not the same thing: the deployed build carries Vercel's own
 * environment, its routing and its edge. A test that only ever runs locally cannot tell you the
 * deployment works, which is the question being asked here.
 */
export default defineConfig({
  testDir: "./e2e-remote",
  outputDir: "./artifacts/test-results-deployed",
  timeout: 150_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  globalSetup: "./playwright.deployed.setup.ts",
  use: {
    baseURL: process.env.DEPLOYED_URL,
    // The bypass cookie from globalSetup, so each test starts past Vercel's SSO wall.
    storageState: "artifacts/deployed-auth.json",
    trace: "retain-on-failure",
    video: "off",
    ...devices["Pixel 7"],
  },
});
