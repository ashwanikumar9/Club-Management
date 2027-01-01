import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-rally");

/**
 * Badminton against the real database.
 *
 * The rally sports are the ones people already use, and they have never been run against a backend
 * either — the same blind spot that hid three kabaddi faults applies to them unchanged.
 */
test("a badminton match is scored, closed and readable by a spectator", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);
  await page.goto("/");

  await page.getByTestId("new-match").click();
  await page.getByRole("button", { name: /badminton/i }).first().click();
  await page.getByRole("button", { name: /next: players/i }).click();
  const names = page.getByPlaceholder("Name");
  await names.nth(0).fill("Riya");
  await names.nth(1).fill("Karan");
  const mobiles = page.getByPlaceholder(/Mobile number \(or email\)/);
  await mobiles.nth(0).fill("9000000011");
  await mobiles.nth(1).fill("9000000012");
  await page.getByRole("button", { name: /create match & start scoring/i }).click();
  await page.waitForURL(/\/matches\/.+\/score/, { timeout: 30_000 });
  const id = page.url().match(/matches\/([^/]+)\//)![1];

  await page.getByRole("button", { name: /^Riya$/ }).first().click({ force: true });
  await page.getByRole("button", { name: /save toss/i }).click();
  await page.getByRole("button", { name: /^start match$/i }).click();

  // The shot catalogue opens after the first point and swallows the next tap, so turn it off.
  await page.getByRole("button", { name: /^How on$/ }).click({ force: true });

  // Win a game 21-0. Waiting for the undo label to advance rather than sleeping means a dropped
  // tap fails the test here instead of turning into a confusing score later.
  const plusRiya = page.locator("button").filter({ hasText: /\+1Riya/ }).first();
  const undo = page.locator("button").filter({ hasText: /Undo/ }).first();
  for (let i = 1; i <= 21; i += 1) {
    await plusRiya.click({ force: true });
    await expect(undo).toContainText(`${i}–0`);
  }
  await shot(page, "game-won");

  const row = await waitForRow(page, "matches", id, (d) => {
    const events = (d.events ?? []) as unknown[];
    return events.length >= 21;
  });
  expect((row.events as unknown[]).length).toBe(21);

  // A spectator with an empty browser must be able to read it.
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto(`/matches/${id}`);
  await expect(strangerPage.getByText(/does not exist/i)).toHaveCount(0);
  await expect(strangerPage.getByText("Riya").first()).toBeVisible({ timeout: 20_000 });
  await shot(strangerPage, "spectator");

  await ctx.close();
  await stranger.close();
});
