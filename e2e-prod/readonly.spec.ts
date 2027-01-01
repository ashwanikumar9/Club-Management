import { expect, test } from "@playwright/test";

/**
 * Production, read only.
 *
 * Deliberately creates nothing. Production holds real records, and a scoring test that writes to it
 * leaves fake matches in somebody's career history — so this checks only what can be checked by
 * looking: that the app comes up, that it is talking to the production database, that the two new
 * sports are reachable, and that the existing records still render.
 *
 * The writing journeys run against the test database instead, which is what it is for.
 */
test("the production site comes up and is connected to the database", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTitle("Connected to the database")).toBeVisible();
  await expect(page.locator("header")).toContainText("Khelfolio");
});

test("the existing production records still render", async ({ page }) => {
  await page.goto("/");
  // The production database holds real matches; the list must show something rather than sit empty.
  await expect(page.getByTestId("results").or(page.getByTestId("live-now")).first()).toBeVisible({
    timeout: 30_000,
  });
});

/**
 * The new routes shipped.
 *
 * Signed out, every creation screen asks you to sign in rather than showing its form — which is
 * correct, and is as far as a read-only check can go: signing in here would mean creating an
 * account and writing to production. That the route renders its own signed-out state at all is
 * what proves the page and its bundle shipped, rather than 404ing.
 */
test("the cricket and athletics routes shipped and ask for a sign-in", async ({ page }) => {
  for (const path of ["/cricket/new", "/athletics/new", "/matches/new"]) {
    await page.goto(path);
    await expect(page.locator("text=/Sign in/i").first()).toBeVisible();
    // A missing route would render the 404 instead of the app's own prompt.
    await expect(page.locator("text=404")).toHaveCount(0);
  }
});

test("the production bundle carries both new sports", async ({ page }) => {
  // The picker's tiles are rendered client-side once a scorer is signed in, so they are not in the
  // server HTML. Reading the shipped JavaScript is the honest read-only way to prove they are in
  // this build: signing in would mean creating an account against the real database.
  await page.goto("/matches/new");
  const chunks = await page.evaluate(() =>
    [...document.querySelectorAll("script[src]")].map((s) => (s as HTMLScriptElement).src),
  );
  expect(chunks.length).toBeGreaterThan(0);

  let cricket = false;
  let athletics = false;
  for (const src of chunks) {
    const body = await (await page.request.get(src)).text();
    if (body.includes("/cricket/new")) cricket = true;
    if (body.includes("/athletics/new")) athletics = true;
  }
  expect(cricket, "the cricket route is in the shipped bundle").toBe(true);
  expect(athletics, "the athletics route is in the shipped bundle").toBe(true);
});

test("a match that is not there explains itself rather than breaking", async ({ page }) => {
  await page.goto("/cricket/does-not-exist");
  await expect(page.getByTestId("match-missing")).toBeVisible();
});
