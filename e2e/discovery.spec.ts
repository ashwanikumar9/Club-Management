/**
 * What a first-time viewer can find.
 *
 * The bug these were written for: the home page read only the rally collection, so a kabaddi,
 * kho-kho or football match existed but appeared nowhere — not under Live now, not under Results.
 * Someone arriving at the app could only reach them by knowing the URL.
 */
import { expect, test, type Page } from "@playwright/test";
import { confirmTap, signIn } from "./helpers";

async function liveFootball(page: Page) {
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill("Bihar FC");
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("squad-a").fill("1 Gurpreet\n9 Sunil");
  await page.getByTestId("squad-b").fill("1 Amrinder");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 15000 });
  const url = page.url().replace("/score", "");
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-football").click({ force: true });
  return url;
}

async function finishedKabaddi(page: Page) {
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });
  await page.getByTestId("touches-2").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await confirmTap(page, "close-kabaddi");
  await page.waitForTimeout(300);
}

test("every sport reaches the home page, live and finished", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await liveFootball(page);
  await finishedKabaddi(page);

  await page.goto("/");
  await expect(page.getByTestId("live-now")).toContainText("Bihar FC");
  await expect(page.getByTestId("live-now")).toContainText("Football");
  await expect(page.getByTestId("results")).toContainText("Patna Pirates");
  await expect(page.getByTestId("results")).toContainText(/win 2–0/);

  // And the live card is the way in, not just a label.
  await page.getByTestId("live-now").getByText("Bihar FC").first().click();
  await page.waitForURL(/\/football\//, { timeout: 15000 });
});

test("a viewer is offered a way to browse, not only to create", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await expect(page.getByRole("link", { name: /Find a match, player or team/ })).toBeVisible();
});

test("a spectator sees the score and no controls, and is not told to tap the clock", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const url = await liveFootball(page);

  await page.evaluate(() => {
    localStorage.removeItem("cm.user.v1");
    sessionStorage.removeItem("cm.user.v1");
  });
  // The scoring screen tells somebody without access why there is nothing to tap.
  await page.goto(`${url}/score`, { waitUntil: "networkidle" });
  await expect(page.getByText(/do not have scoring access/)).toBeVisible();
  // The public page does not: a spectator never asked to score.
  await page.goto(url, { waitUntil: "networkidle" });
  await expect(page.getByTestId("football-status")).toBeVisible();
  await expect(page.getByText(/do not have scoring access/)).toHaveCount(0);
  await expect(page.getByTestId("panel-goal")).toHaveCount(0);
  await expect(page.getByTestId("officials-toggle")).toHaveCount(0);
  // The clock is not tappable for them, so it should not invite a tap.
  await expect(page.getByText("Clock running")).toBeVisible();
  await expect(page.getByText(/tap to pause/)).toHaveCount(0);
  // Nor is a "public view" link useful to someone already on it.
  await expect(page.getByRole("link", { name: /Public view/ })).toHaveCount(0);
});

test("a dead match link explains itself instead of saying nothing", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/football/does-not-exist");
  await expect(page.getByTestId("match-missing")).toContainText("isn’t here");
  await expect(page.getByTestId("match-missing")).toContainText(/prototype mode/);
  await expect(page.getByRole("link", { name: /Find a match/ })).toBeVisible();
});
