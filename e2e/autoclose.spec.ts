import { expect, test, type Page } from "@playwright/test";
import { createMatch, shotter, signIn, signOut, startPlay } from "./helpers";

const shot = shotter("autoclose");

/**
 * What a scorer does at the end of a match: hands the phone back and walks off.
 *
 * The clock is the browser's own, moved on by hand, so an hour takes a moment.
 */
async function at(page: Page, time = "2027-01-02T10:00:00") {
  await page.clock.install({ time: new Date(time) });
  await page.goto("/");
}
const minutes = (page: Page, n: number) => page.clock.fastForward(n * 60_000);

async function finishBadminton(page: Page) {
  const id = await createMatch(page);
  // One short game, so that it can be played out by hand.
  await page.evaluate((mid) => {
    const all = JSON.parse(localStorage.getItem("cm.matches.v2")!);
    all[mid].rules = { ...all[mid].rules, bestOf: 1, pointsPerSet: 3, decidingSetPoints: 3, winBy: 1, cap: null };
    localStorage.setItem("cm.matches.v2", JSON.stringify(all));
  }, id);
  await page.reload();
  await startPlay(page);
  for (let i = 0; i < 3; i++) {
    await page.getByRole("button", { name: /^\+1\s*Riya/ }).click();
    const skip = page.getByRole("button", { name: /^skip/i });
    if (await skip.count()) await skip.first().click();
  }
  await expect(page.getByText("Riya wins the match", { exact: true })).toBeVisible();
  return id;
}

test("a match that is over is not live, and closes by itself after an hour", async ({ page }) => {
  await at(page);
  await signIn(page);
  const id = await finishBadminton(page);
  await expect(page.getByText(/closes by itself after an hour/)).toBeVisible();

  await page.goto("/");
  await expect(page.getByTestId("live-now")).toHaveCount(0);
  const card = page.locator(`a[href="/matches/${id}"]`).first();
  await expect(card).toContainText("Finished");
  await shot(page, "home-finished");

  await minutes(page, 50);
  await expect(card).toContainText("Finished");
  await minutes(page, 11);
  await expect(card).toContainText("Final");
  const stored = await page.evaluate((mid) => JSON.parse(localStorage.getItem("cm.matches.v2")!)[mid], id);
  expect(stored).toMatchObject({ status: "closed", autoClosed: true });

  await page.goto(`/matches/${id}`);
  await expect(page.getByText("Winner")).toBeVisible();
  await expect(page.getByTestId("closed-itself")).toHaveText("Closed automatically, as nothing changed for an hour.");
  await shot(page, "match-closed");
});

test("somebody only watching sees it closed, though their phone may not write that down", async ({ page }) => {
  await at(page);
  await signIn(page);
  const id = await finishBadminton(page);
  await signOut(page);
  await page.goto(`/matches/${id}`);
  await minutes(page, 61);
  await expect(page.getByTestId("closed-itself")).toBeVisible();
  const stored = await page.evaluate((mid) => JSON.parse(localStorage.getItem("cm.matches.v2")!)[mid], id);
  expect(stored.status).toBe("live");
});

test("a match stopped halfway has no winner, and whoever was scoring can carry on", async ({ page }) => {
  await at(page);
  await signIn(page);
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna");
  await page.getByPlaceholder(/Other team/).fill("Bengal");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/);
  await page.getByTestId("toss-A").click();
  await page.getByTestId("start-kabaddi").click();
  await page.getByTestId("touches-2").click();
  await page.getByTestId("raider-safe").click();
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live");

  // Twenty minutes of the half were still to play, so the hour starts when that clock runs out.
  await minutes(page, 75);
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live");
  await minutes(page, 6);
  await expect(page.getByTestId("kabaddi-status")).toContainText("Final");
  await expect(page.getByTestId("closed-itself")).toContainText("there is no result");
  await expect(page.getByTestId("kabaddi-result")).not.toContainText(/won|win/i);
  await shot(page, "stopped-halfway");

  const again = page.getByTestId("reopen-match");
  await expect(again).toContainText("Carry on scoring");
  await again.click();
  await again.click();
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live");
  await expect(page.getByTestId("closed-itself")).toHaveCount(0);
  await page.getByTestId("touches-1").click();
  await page.getByTestId("raider-safe").click();
  await expect(page.getByTestId("score-A").or(page.getByTestId("score-B")).filter({ hasText: /^[23]$/ }).first()).toBeVisible();
  await minutes(page, 30);
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live");
});
