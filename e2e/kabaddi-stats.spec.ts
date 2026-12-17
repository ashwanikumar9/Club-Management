import { expect, test } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("kabaddi-stats");

/**
 * Super 10s, High 5s and super tackles in the scorer screen.
 *
 * The milestones are published thresholds, so the test drives the real UI to the boundary rather
 * than trusting the library tests alone: a picker that silently fails to attach a raider would make
 * every one of those library tests irrelevant.
 */
async function setUp(page: import("@playwright/test").Page, squads = true) {
  await page.goto("/");
  await signIn(page);
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");
  if (squads) {
    await page.getByTestId("squad-a").fill("7 Pardeep\n1 Rohit");
    await page.getByTestId("squad-b").fill("9 Maninder\n3 Surjeet\n5 Fazel");
  }
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live");
}

/** One raid: touches, then home or out. */
async function raid(page: import("@playwright/test").Page, touches: number, home = true) {
  await page.getByTestId(`touches-${touches}`).click({ force: true });
  await page.getByTestId(home ? "raider-safe" : "raider-out").click({ force: true });
  await page.waitForTimeout(120);
}

test("with no squad, nobody is credited and the stat line stays hidden", async ({ page }) => {
  await setUp(page, false);
  await raid(page, 2);
  // With nobody named, the raiding table has no rows to show.
  await page.getByTestId("tab-scorecard").click();
  await expect(page.getByTestId("raiding-A")).toContainText(/No players were named/i);
  await shot(page, "no-players-no-stats");
});

/** Picks the raider by name before recording the raid. */
async function pickRaider(page: import("@playwright/test").Page, name: string) {
  await page.getByTestId("raider-picker").getByRole("button", { name: new RegExp(name) }).click({ force: true });
}

test("a raider reaching ten raid points earns a Super 10", async ({ page }) => {
  await setUp(page);

  // One touch each way per cycle: the side that was touched revives, so the mat stays full and the
  // match never all-outs before the tenth point.
  for (let i = 0; i < 10; i += 1) {
    await pickRaider(page, "Pardeep");
    await raid(page, 1);
    await pickRaider(page, "Maninder");
    await raid(page, 1);
  }

  await page.getByTestId("tab-scorecard").click();
  const stats = page.getByTestId("raiding-A");
  await expect(stats).toContainText("Pardeep");
  // Both raiders took ten, because each cycle gives a point to each side, so both earn the badge.
  await expect(page.getByTestId("badge-super-10")).toHaveCount(2);
  await page.getByTestId("tab-summary").click();
  await expect(page.getByTestId("summary-awards")).toContainText(/Super 10/i);
  await shot(page, "super-10");
});

test("a defender reaching five tackle points earns a High 5", async ({ page }) => {
  await setUp(page);

  for (let i = 0; i < 5; i += 1) {
    await pickRaider(page, "Pardeep");
    await page.getByTestId("tackler-picker").getByRole("button", { name: /Surjeet/ }).click({ force: true });
    await raid(page, 0, false);
    await pickRaider(page, "Maninder");
    await raid(page, 1);
  }

  await page.getByTestId("tab-scorecard").click();
  await expect(page.getByTestId("badge-high-5").first()).toBeVisible();
  await shot(page, "high-5");
});

test("super tackles are credited and shown", async ({ page }) => {
  await setUp(page);
  await raid(page, 4); // Bengal down to 3 on the mat.
  await raid(page, 0); // Bengal raid empty.
  await raid(page, 0, false); // Patna's raider caught by three defenders.
  await expect(page.getByTestId("kabaddi-feed")).toContainText(/super tackle/i);
  await expect(page.getByTestId("score-B")).toHaveText("2");
  await shot(page, "super-tackle");
});
