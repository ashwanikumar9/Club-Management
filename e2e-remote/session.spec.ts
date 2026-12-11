import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-session");

async function liveMatch(page: import("@playwright/test").Page, a: string, b: string) {
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill(a);
  await page.getByPlaceholder(/Other team/).fill(b);
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  return id;
}

/**
 * Two tabs of the same browser.
 *
 * Common at a club: the scoreboard on one tab, the draw on another. They share storage, so a point
 * scored in one must not leave the other showing a stale score — and, worse, must not let the
 * stale tab write that stale score back over the good one.
 */
test("a second tab of the same browser keeps up", async ({ context }) => {
  const scorer = await context.newPage();
  await signInForReal(scorer, SCORER_A);
  const id = await liveMatch(scorer, "Tab One", "Tab Two");

  const watcher = await context.newPage();
  await watcher.goto(`/kabaddi/${id}`);
  await expect(watcher.getByTestId("score-A")).toHaveText("0");

  await scorer.getByTestId("touches-2").click({ force: true });
  await scorer.getByTestId("raider-safe").click({ force: true });
  await expect(scorer.getByTestId("score-A")).toHaveText("2");

  await expect(watcher.getByTestId("score-A")).toHaveText("2", { timeout: 25_000 });
  await shot(watcher, "second-tab-kept-up");

  // And the database holds exactly one raid, not one per tab.
  const row = await waitForRow(scorer, "kabaddi", id, (d) => (d.events as unknown[]).length >= 1);
  expect((row.events as unknown[]).length).toBe(1);
});

/**
 * Signing out in the middle of a match.
 *
 * Someone hands the phone back, or taps the wrong thing. Whatever happens next, the match already
 * recorded must not be damaged, and the signed-out person must not still be able to score.
 */
test("signing out mid-match keeps what was scored and stops further scoring", async ({ page }) => {
  await signInForReal(page, SCORER_A);
  const id = await liveMatch(page, "Signout XI", "Stayput FC");

  await page.getByTestId("touches-3").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("3");
  await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);

  await page.getByRole("button", { name: /signed in as/i }).click();
  await page.getByRole("button", { name: /^sign out$/i }).click();

  // Assert on this page rather than navigating: the test harness re-injects the session on every
  // page load, so a navigation would quietly sign the person back in and prove nothing.
  await expect(page.getByRole("button", { name: /^sign in$/i })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/do not have scoring access/i)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("touches-1")).toHaveCount(0);
  await expect(page.getByTestId("kabaddi-clock")).toBeDisabled();
  await shot(page, "signed-out");

  // The score the signed-out person is left looking at is still the real one, not an empty match.
  await expect(page.getByTestId("score-A")).toHaveText("3");

  // And the match in the database is untouched by the sign-out.
  const after = await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);
  expect((after.events as unknown[]).length).toBe(1);
  expect(after.status).toBe("live");
});
