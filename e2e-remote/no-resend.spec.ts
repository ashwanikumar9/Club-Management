import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-no-resend");

/**
 * The outbox must stay quiet once everything is saved.
 *
 * It re-sends anything the database has not acknowledged, on every page load, every reconnect and
 * every five minutes. That is only safe because acknowledgements are recorded — when creating a
 * match forgot to record one, every match ever made in that browser counted as unsent and was
 * re-uploaded on every single page load, for ever, getting slower the longer the app was used.
 * Nothing about that is visible on screen, which is exactly why it needs a test watching the wire.
 */
test("a saved match is not re-uploaded on later visits", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Quiet Outbox XI");
  await page.getByPlaceholder(/Other team/).fill("Chatty FC");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  await page.getByTestId("touches-2").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);
  await page.waitForTimeout(2500); // let the queue drain fully

  // From here on, nothing is owed. Watch for this match being sent again. Other requests are fine: the app
  // asks who is signed in and what people are called, and closes old matches nobody has touched.
  const writes: string[] = [];
  page.on("request", (r) => {
    const method = r.method();
    if (r.url().includes("/rest/v1/documents") && (method === "POST" || method === "PATCH") && (r.url().includes(id) || r.postData()?.includes(id))) {
      writes.push(`${method} ${r.url().split("/rest/v1/")[1].split("?")[0]}`);
    }
  });

  // Three ordinary visits: each one triggers a load and a flush.
  for (const path of ["/", `/kabaddi/${id}`, "/search"]) {
    await page.goto(path);
    await page.waitForTimeout(2500);
  }
  // And a return to the foreground, which also flushes.
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForTimeout(2500);
  await shot(page, "after-revisits");

  expect(writes).toEqual([]);

  // The match is still exactly as it was: one raid, not a re-upload that reset anything.
  const row = await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);
  expect((row.events as unknown[]).length).toBe(1);

  await ctx.close();
});
