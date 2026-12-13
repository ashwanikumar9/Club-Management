import { expect, test } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("kabaddi");

async function newMatch(page: import("@playwright/test").Page) {
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });
}

async function start(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: /Patna Pirates/ }).first().click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live");
}

/** Records one raid: pick the touch count, then say whether the raider got back. */
async function raid(page: import("@playwright/test").Page, touches: number, home = true) {
  await page.getByTestId(`touches-${touches}`).click({ force: true });
  await page.getByTestId(home ? "raider-safe" : "raider-out").click({ force: true });
  await page.waitForTimeout(150);
}

test("create a kabaddi match, record the toss and start", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await shot(page, "toss");
  await start(page);
  await shot(page, "live");
  await expect(page.getByTestId("score-A")).toHaveText("0");
  await expect(page.getByTestId("on-mat-A")).toContainText("7 on mat");
});

test("touch points score and revive, and an all out gives two extra", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await raid(page, 4); // Patna touch 4: Bengal down to 3 on the mat.
  await expect(page.getByTestId("score-A")).toHaveText("4");
  await expect(page.getByTestId("on-mat-B")).toContainText("3 on mat");
  await shot(page, "four-touches");

  await raid(page, 0); // Bengal raid empty, nobody revives.
  await raid(page, 3); // Patna take the last three: all out.
  // 4 + 3 touch points plus 2 for the all out.
  await expect(page.getByTestId("score-A")).toHaveText("9");
  await expect(page.getByTestId("on-mat-B")).toContainText("7 on mat");
  await expect(page.getByTestId("kabaddi-feed")).toContainText(/ALL OUT|Lona/i);
  await shot(page, "all-out");
});

test("two empty raids make the next one do-or-die", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await raid(page, 0);
  await raid(page, 0);
  await raid(page, 0);
  await raid(page, 0);
  await expect(page.getByTestId("do-or-die")).toBeVisible();
  await shot(page, "do-or-die");
});

test("a tackle with three defenders left is a super tackle", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await raid(page, 4); // Bengal down to 3.
  await raid(page, 0); // Bengal raid empty.
  await raid(page, 0, false); // Patna's raider is caught by three defenders.
  await expect(page.getByTestId("kabaddi-feed")).toContainText(/super tackle/i);
  await expect(page.getByTestId("score-B")).toHaveText("2");
  await shot(page, "super-tackle");
});

test("undo removes the last raid", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await raid(page, 2);
  await expect(page.getByTestId("score-A")).toHaveText("2");
  await page.getByTestId("kabaddi-undo").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("0");
});

test("a spectator sees the score but no controls", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await raid(page, 2);
  const url = page.url().replace("/score", "");

  await page.evaluate(() => {
    sessionStorage.removeItem("cm.user.v1");
    localStorage.removeItem("cm.user.v1");
  });
  await page.goto(url);
  await expect(page.getByTestId("score-A")).toHaveText("2");
  await expect(page.getByTestId("raider-safe")).toHaveCount(0);
  await shot(page, "public-view");
});
