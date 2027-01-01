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

/** Every record already there, opened the way somebody with its link would. Signed out, so nothing can be saved. */
test("every existing record opens, and fits on a small phone", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 360, height: 780 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`${page.url()}: ${e.message}`));
  await page.goto("/");
  await expect(page.getByTitle("Connected to the database")).toBeVisible();

  // The app keeps what it has loaded in this browser. Ids only: names and contacts stay out of the log.
  await expect
    .poll(() => page.evaluate(() => Object.keys(JSON.parse(localStorage.getItem("cm.matches.v2") ?? "{}")).length), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await page.waitForTimeout(2500);
  const ids = await page.evaluate(() => {
    const read = (key: string) => Object.keys(JSON.parse(localStorage.getItem(key) ?? "{}"));
    return [
      ...read("cm.matches.v2").map((id) => `/matches/${id}`),
      ...read("cm.ties.v1").map((id) => `/ties/${id}`),
      ...read("cm.tournaments.v2").map((id) => `/tournaments/${id}`),
      ...read("cm.meets.v1").map((id) => `/meets/${id}`),
      ...read("cm.teams.v1").map((id) => `/teams/${id}`),
      ...read("cm.players.v1").map((id) => `/players/${id}`),
    ];
  });
  expect(ids.length).toBeGreaterThan(0);
  for (const path of ids) {
    await page.goto(path);
    await expect(page.locator("main")).not.toContainText(/^Loading…$/);
    await expect(page.locator("main"), path).not.toContainText(/does not exist|something went wrong|application error/i);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide, `${path} runs off the side`).toBeLessThanOrEqual(0);
  }
  console.log(`${ids.length} records opened`);
  expect(errors).toEqual([]);
});

test("the scoring link page and the new scoring rules shipped", async ({ page }) => {
  // A link to nothing: the page itself has to exist for every sport, and say so in words.
  for (const sport of ["matches", "kabaddi", "khokho", "football", "cricket", "athletics"]) {
    const res = await page.goto(`/${sport}/nothing-here/join/notarealcode`);
    expect(res?.status(), sport).toBe(200);
    await expect(page.locator("main"), sport).toContainText(/does not exist/i);
  }
});

test("nobody signed out can read a scoring code or use the join function", async ({ page }) => {
  let key = "";
  let url = "";
  page.on("request", (r) => {
    if (r.url().includes(".supabase.co/rest/v1/")) {
      url ||= new URL(r.url()).origin;
      key ||= r.headers()["apikey"] ?? "";
    }
  });
  await page.goto("/");
  await expect(page.getByTitle("Connected to the database")).toBeVisible();
  await expect.poll(() => !!key && !!url).toBe(true);
  const headers = { apikey: key, "Content-Type": "application/json" };
  const codes = await page.request.get(`${url}/rest/v1/scorer_links?select=code`, { headers });
  expect(codes.ok() ? await codes.json() : []).toEqual([]);
  // Refused before it looks at anything, so this cannot change a record.
  const join = await page.request.post(`${url}/rest/v1/rpc/join_scoring`, { headers, data: { col: "matches", doc_id: "nothing-here", invite_code: "notarealcode" } });
  expect(join.ok()).toBe(false);
});
