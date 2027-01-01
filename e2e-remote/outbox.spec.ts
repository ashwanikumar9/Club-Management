import { expect, test } from "@playwright/test";
import { SCORER_A, findKabaddiByTeam, recognised, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-outbox");

/**
 * Work survives the app being closed while offline.
 *
 * Retrying in memory covers a dropout that ends while the page stays open. It cannot cover the
 * ordinary case: the signal goes, the scorer keeps scoring, the phone locks or the tab is closed,
 * and the app is opened again on the bus home. Everything in memory is gone by then, so the only
 * thing that can rescue those points is a durable note of what the database has not acknowledged.
 */
test("points scored offline survive a reload and save when the signal returns", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Bengaluru Bulls");
  await page.getByPlaceholder(/Other team/).fill("Puneri Paltan");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });

  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId("touches-1").click({ force: true });
    await page.getByTestId("raider-safe").click({ force: true });
    await page.waitForTimeout(400);
  }
  await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 2);

  // Signal goes; scoring continues.
  await ctx.setOffline(true);
  for (let i = 0; i < 3; i += 1) {
    await page.getByTestId("touches-1").click({ force: true });
    await page.getByTestId("raider-safe").click({ force: true });
    await page.waitForTimeout(400);
  }
  await expect(page.getByTestId("score-A")).toHaveText("3");

  await shot(page, "offline-scoring");

  // The app is closed while still offline — the phone locks, or the scorer swipes the tab away.
  // Every retry held in memory dies here, which is what used to make these three raids
  // unrecoverable. (The page cannot simply be reloaded offline: there is no service worker, so a
  // reload with no signal fails to load at all. Closing it is both realistic and the harsher test.)
  await page.close();

  // Later, with signal, they open the app again. Same browser, same storage, new page.
  await ctx.setOffline(false);
  const reopened = await ctx.newPage();
  await reopened.goto(`/kabaddi/${id}/score`);

  const row = await waitForRow(reopened, "kabaddi", id, (d) => (d.events as unknown[]).length === 5, 60_000);
  expect((row.events as unknown[]).length).toBe(5);
  await expect(reopened.getByTestId("score-A")).toHaveText("3");
  await shot(reopened, "recovered");

  await ctx.close();
});

/**
 * Where offline support stops today.
 *
 * Scoring survives losing signal on the page you are already on, and the outbox saves it afterwards.
 * What does not work is opening the app or moving to another page without a connection: there is no
 * service worker, so a cold load fetches nothing, and App Router navigation fetches the next route
 * from the server. Creating a match therefore needs signal even though scoring one does not. This
 * test records that boundary so it is a known limit rather than a surprise at a tournament.
 */
test("a match created offline still reaches the database later", async ({ browser }) => {
  // A name of its own per run. Looking the match up by team name is the only way to find it when
  // the navigation that would have shown its id may not have happened — but a fixed name makes the
  // test depend on an empty database, which is not a property a test should need.
  const team = `Offline United ${Date.now().toString(36)}`;
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);
  await page.goto("/kabaddi/new");
  await recognised(page);

  await ctx.setOffline(true);
  await page.getByPlaceholder(/Raiding team/).fill(team);
  await page.getByPlaceholder(/Other team/).fill("Nowhere FC");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForTimeout(3000);

  // Whether the move to the scoring screen succeeds is luck: App Router fetches the next route
  // from the server, but Next may already have prefetched it. Asserting that it fails made this
  // test flaky and overstated the limit — offline navigation works when the route happens to be
  // prefetched and not otherwise. Either way the match is created on the device, which is what
  // this test is about, so record which happened and carry on.
  await shot(page, page.url().includes("/score") ? "navigated-offline-prefetched" : "navigation-failed-offline");

  // Signal returns and the app is opened again. The match exists nowhere but this phone right now,
  // so if it turns up in the database it can only have got there by the app sending it unprompted.
  await page.close();
  await ctx.setOffline(false);
  const reopened = await ctx.newPage();
  await reopened.goto("/");

  const deadline = Date.now() + 60_000;
  let found: { id: string }[] = [];
  while (Date.now() < deadline) {
    found = await findKabaddiByTeam(reopened, team);
    if (found.length > 0) break;
    await reopened.waitForTimeout(1500);
  }
  expect(found.length).toBe(1);
  await shot(reopened, "created-offline-recovered");

  await ctx.close();
});
