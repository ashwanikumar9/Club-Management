/**
 * Shirt numbers and the player actions, from the scorer's side of the glass.
 *
 * The thing worth proving in a browser, rather than in a unit test, is that the number a scorer
 * reads on a shirt is the number that player is actually wearing — that the picker, the squad panel
 * and the creation form all agree. A shirt with the wrong number on it is worse than no shirt.
 */
import { expect, test, type Page } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("jersey");

async function newMatch(page: Page) {
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill("Bihar FC");
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("squad-a").fill("1 Gurpreet\n9 Sunil\n7 Manvir");
  await page.getByTestId("squad-b").fill("1 Amrinder\n11 Chhetri");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 15000 });
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-football").click({ force: true });
  await expect(page.getByTestId("football-status")).toContainText("Live");
}

test("the shirt a scorer taps carries the player's number and name", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);

  await page.getByTestId("panel-goal").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  const picker = page.getByTestId("scorer-picker");

  // The number is on the shirt and the name is under it — both readable without opening anything.
  const sunil = picker.getByRole("button", { name: /Sunil/ });
  await expect(sunil).toHaveAttribute("data-jersey", "9");
  await expect(sunil).toContainText("Sunil");
  await expect(picker.getByRole("button", { name: /Gurpreet/ })).toHaveAttribute("data-jersey", "1");
  await shot(page, "picker");
});

test("a shirt number set on the scorer screen shows up on the next shirt tapped", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);

  await page.getByTestId("squad-numbers-toggle").click({ force: true });
  await shot(page, "squad-numbers");
  const manvir = page.locator('[data-testid^="jersey-input-"]').nth(2);
  await manvir.fill("17");
  await manvir.press("Enter");
  await page.waitForTimeout(200);

  await page.getByTestId("panel-goal").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await expect(page.getByTestId("scorer-picker").getByRole("button", { name: /Manvir/ })).toHaveAttribute(
    "data-jersey",
    "17",
  );
});

test("two players in one side cannot wear the same number", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);

  await page.getByTestId("squad-numbers-toggle").click({ force: true });
  const second = page.locator('[data-testid^="jersey-input-"]').nth(1);
  await second.fill("1");
  await second.press("Enter");

  await expect(page.locator("body")).toContainText(/already has shirt 1/);
});

test("shirt numbers can be set while the squad is still being typed", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill("Bihar FC");
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("squad-a").fill("Gurpreet\nSunil");

  await page.getByTestId("squad-a-numbers-toggle").click({ force: true });
  await page.getByTestId("squad-a-numbers-input-0").fill("1");
  await page.getByTestId("squad-a-numbers-input-1").fill("9");
  // The number is written back into the squad text, which is what the match is created from.
  await expect(page.getByTestId("squad-a")).toHaveValue("1 Gurpreet\n9 Sunil");
  await shot(page, "creation");

  await page.getByTestId("squad-b").fill("1 Amrinder");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 15000 });
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-football").click({ force: true });

  await page.getByTestId("panel-goal").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await expect(page.getByTestId("scorer-picker").getByRole("button", { name: /Sunil/ })).toHaveAttribute(
    "data-jersey",
    "9",
  );
});

test("a dribble and a save are credited to the player without touching the score", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);

  await page.getByTestId("panel-action").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await page.getByTestId("action-picker").getByRole("button", { name: /Sunil/ }).click({ force: true });
  await page.getByTestId("action-dribble").click({ force: true });
  await page.waitForTimeout(200);

  await expect(page.getByTestId("score-A")).toHaveText("0");
  await expect(page.getByTestId("football-feed")).toContainText("Sunil");
  await shot(page, "action");

  await page.getByTestId("panel-action").click({ force: true });
  await page.getByTestId("action-picker").getByRole("button", { name: /Gurpreet/ }).click({ force: true });
  await page.getByTestId("action-save").click({ force: true });
  await page.waitForTimeout(200);

  await expect(page.getByTestId("score-A")).toHaveText("0");
  await expect(page.getByTestId("score-B")).toHaveText("0");
});

test("every team sport offers the shirt panel", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Jaipur");
  await page.getByTestId("squad-a").fill("7 Pardeep\n1 Mohit");
  await page.getByTestId("squad-b").fill("9 Deepak");
  await expect(page.getByTestId("squad-a-numbers-toggle")).toBeVisible();
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });
  await expect(page.getByTestId("squad-numbers-toggle")).toBeVisible();

  await page.goto("/khokho/new");
  await page.getByTestId("team-a").fill("Maharashtra");
  await page.getByTestId("team-b").fill("Odisha");
  await page.getByTestId("squad-a").fill("5 Ramji\n3 Aniket");
  await page.getByTestId("squad-b").fill("8 Suraj");
  await expect(page.getByTestId("squad-a-numbers-toggle")).toBeVisible();
});

test("a very long team name does not push the form's buttons off the screen", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill("Team ".padEnd(90, "x"));
  await page.getByTestId("squad-a").fill("1 Gurpreet");
  // The shirt panel's label carries the team name, so an unclipped one covered the create button.
  await expect(page.getByTestId("create-football")).toBeVisible();
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 15000 });
});

test("the screen says what to do next, and what a control will do before it does it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill("Bihar FC");
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("squad-a").fill("1 Gurpreet\n9 Sunil");
  await page.getByTestId("squad-b").fill("1 Amrinder");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 15000 });

  // Before the toss, the screen asks for the toss.
  await expect(page.getByTestId("next-step")).toContainText(/team kicking off/i);
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("next-step")).toContainText(/Kick off/i);
  await page.getByTestId("start-football").click({ force: true });
  await expect(page.getByTestId("next-step")).toContainText(/Record goals/i);

  // Each tab says what it records, without being tapped first.
  await expect(page.getByTestId("panel-hint")).toContainText(/Adds a goal/i);
  await page.getByTestId("panel-action").click();
  await expect(page.getByTestId("panel-hint")).toContainText(/without changing the score/i);

  // Closing the match says what it will do, and asks twice.
  const close = page.getByTestId("close-football");
  await expect(page.getByTestId("close-football-hint")).toContainText(/Writes the result as it stands/i);
  await close.click();
  await expect(close).toContainText(/Tap again/i);
  await expect(page.getByTestId("football-status")).not.toContainText("Final");

  // And it can be backed out of.
  await page.getByTestId("close-football-cancel").click();
  await expect(close).not.toContainText(/Tap again/i);
  await expect(page.getByTestId("football-status")).toContainText("Live");
});
