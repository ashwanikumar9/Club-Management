import { expect, test } from "@playwright/test";
import { SCORER_A, readRow, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-offline");

/**
 * Scoring through a dropped connection.
 *
 * A mat in a school hall is exactly where the signal goes. The app is built for this — it keeps a
 * local copy and shows the match either way — so the question is not whether scoring continues
 * (it does) but whether the points scored while offline ever reach the database afterwards.
 */
test("raids scored offline reach the database once the connection returns", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Telugu Titans");
  await page.getByPlaceholder(/Other team/).fill("Gujarat Giants");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });

  // Two raids with a connection.
  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId("touches-1").click({ force: true });
    await page.getByTestId("raider-safe").click({ force: true });
    await page.waitForTimeout(400);
  }
  await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 2);

  // The signal goes.
  await ctx.setOffline(true);
  for (let i = 0; i < 3; i += 1) {
    await page.getByTestId("touches-1").click({ force: true });
    await page.getByTestId("raider-safe").click({ force: true });
    await page.waitForTimeout(400);
  }
  // Scoring must continue regardless: this is the part the app gets right.
  await expect(page.getByTestId("score-A")).toHaveText("3");
  await shot(page, "offline-still-scoring");

  // The signal comes back.
  await ctx.setOffline(false);
  await page.waitForTimeout(8000);

  const afterReconnect = await readRow(page, "kabaddi", id);
  const landed = (afterReconnect!.data.events as unknown[]).length;
  console.log(`OFFLINE RESULT after reconnect: ${landed} of 5 raids in the database`);

  // A reload is the realistic next step — the scorer checks the public link, or the phone sleeps.
  await page.reload();
  await page.waitForTimeout(6000);
  const afterReload = await readRow(page, "kabaddi", id);
  const landedAfterReload = (afterReload!.data.events as unknown[]).length;
  console.log(`OFFLINE RESULT after reload: ${landedAfterReload} of 5 raids in the database`);
  console.log(`OFFLINE RESULT screen still shows: ${await page.getByTestId("score-A").textContent()}`);

  expect(landedAfterReload).toBe(5);
  await ctx.close();
});
