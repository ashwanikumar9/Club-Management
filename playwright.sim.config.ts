import { defineConfig, devices } from "@playwright/test";

/**
 * The simulation: whole matches, tournaments and a meet, played the way a person would.
 *
 * Kept apart from e2e/ because it asks a different question. Those tests pin behaviour that is
 * already known to be right; this one plays things out and writes down whatever goes wrong, so a
 * failed check is recorded and the run carries on rather than stopping at the first one.
 *
 * Build with `npm run build:e2e` first: it runs in prototype mode and touches no database.
 */
export default defineConfig({
  testDir: "./sim",
  testMatch: /.*\.sim\.ts/,
  outputDir: "./artifacts/sim/traces",
  timeout: 420_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  workers: Number(process.env.SIM_WORKERS ?? 4),
  retries: 0,
  reporter: [["line"]],
  use: {
    baseURL: "http://localhost:3126",
    trace: "off",
    video: "off",
    actionTimeout: 5_000,
    navigationTimeout: 20_000,
    ...devices["Pixel 7"],
  },
  webServer: {
    command: "npx next start -p 3126",
    url: "http://localhost:3126",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
