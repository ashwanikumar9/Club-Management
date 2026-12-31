import { expect, test, type Page } from "@playwright/test";
import { confirmTap, shotter, signIn } from "./helpers";

const shot = shotter("athletics");

/**
 * Athletics, end to end.
 *
 * Three disciplines means three different screens, so each is walked separately: a race where
 * times are typed in, a throw where the field takes an attempt at a time, and a high jump where
 * the bar sits at one height and each athlete clears it or does not.
 */
async function newEvent(page: Page, presetKey: string, field = "101 Asha\n102 Bina\n103 Chitra") {
  await page.goto("/athletics/new");
  await page.getByTestId(`event-${presetKey}`).click({ force: true });
  await page.getByTestId("field-list").fill(field);
  return page;
}

async function create(page: Page) {
  await page.getByTestId("create-athletics").click();
  await page.waitForURL(/\/athletics\/.+\/score/, { timeout: 15000 });
}

async function start(page: Page) {
  await confirmTap(page, "start-event");
  await expect(page.getByTestId("athletics-status")).toContainText("Live");
}

test("create a 100 m, enter the field and start it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "100m");
  await create(page);

  await expect(page.getByTestId("athletics-name")).toContainText("100 m");
  await expect(page.getByTestId("entrant-101")).toContainText("Asha");
  await shot(page, "entry");
  await start(page);
  await expect(page.getByTestId("time-panel")).toBeVisible();
  await shot(page, "times");
});

test("a race ranks on the clock and writes the time properly", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "100m");
  await create(page);
  await start(page);

  const time = async (bib: string, value: string) => {
    await page.getByTestId(`pick-${bib}`).click({ force: true });
    await page.getByTestId("time-input").fill(value);
    await page.getByTestId("save-time").click({ force: true });
    await page.waitForTimeout(150);
  };

  await time("101", "12.34");
  await time("102", "11.98");
  await time("103", "12.90");

  const rows = page.getByTestId("result-table").locator("tbody tr");
  await expect(rows.nth(0)).toContainText("Bina");
  await expect(rows.nth(0)).toContainText("11.98");
  await expect(rows.nth(2)).toContainText("Chitra");
  await shot(page, "result");
});

test("a time that cannot be read is refused rather than guessed", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "100m");
  await create(page);
  await start(page);

  await page.getByTestId("pick-101").click({ force: true });
  await page.getByTestId("time-input").fill("about twelve");
  await page.getByTestId("save-time").click({ force: true });
  await expect(page.locator("text=not a time I can read")).toBeVisible();
});

test("a runner who does not finish gets no place", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "100m");
  await create(page);
  await start(page);

  await page.getByTestId("pick-101").click({ force: true });
  await page.getByTestId("time-input").fill("12.34");
  await page.getByTestId("save-time").click({ force: true });
  await page.waitForTimeout(150);

  await page.getByTestId("pick-102").click({ force: true });
  await page.getByTestId("status-dnf").click({ force: true });
  await page.waitForTimeout(150);

  await expect(page.getByTestId("placing-102")).toContainText("DNF");
  // Asha finished and so is first; Bina has no place at all.
  await expect(page.getByTestId("placing-101")).toContainText("12.34");
});

test("the wind is recorded on the race, and over the limit it is flagged", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "100m");
  await create(page);
  await start(page);

  await page.getByTestId("wind-input").fill("2.4");
  await page.getByTestId("wind-input").blur();
  await page.waitForTimeout(200);

  await page.getByTestId("pick-101").click({ force: true });
  await page.getByTestId("time-input").fill("11.20");
  await page.getByTestId("save-time").click({ force: true });
  await page.waitForTimeout(150);

  // The mark stands, with a w beside it: a real performance, but not a record.
  await expect(page.getByTestId("placing-101")).toContainText("+2.4");
  await expect(page.getByTestId("placing-101")).toContainText("w");
  await shot(page, "wind");
});

test("a throw takes the whole field through attempt one before attempt two", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "shot_put", "101 Asha\n102 Bina");
  await create(page);
  await start(page);

  await expect(page.getByTestId("attempt-panel")).toContainText("Attempt 1");
  await expect(page.getByTestId("attempt-panel")).toContainText("Asha");

  await page.getByTestId("mark-input").fill("12.00");
  await page.getByTestId("save-mark").click({ force: true });
  await page.waitForTimeout(150);

  // Still attempt 1, now Bina's.
  await expect(page.getByTestId("attempt-panel")).toContainText("Attempt 1");
  await expect(page.getByTestId("attempt-panel")).toContainText("Bina");
  await shot(page, "throw");

  await page.getByTestId("attempt-foul").click({ force: true });
  await page.waitForTimeout(150);
  await expect(page.getByTestId("attempt-panel")).toContainText("Attempt 2");
  // A foul is an X in the box, not a zero.
  await expect(page.getByTestId("attempt-102-1")).toContainText("X");
  await expect(page.getByTestId("attempt-101-1")).toContainText("12.00");
});

test("a high jump records every attempt and ends an athlete after three failures", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/athletics/new");
  await page.getByTestId("event-high_jump").click({ force: true });
  await page.getByTestId("heights").fill("150 155 160");
  await page.getByTestId("field-list").fill("101 Asha\n102 Bina");
  await create(page);
  await start(page);

  await expect(page.getByTestId("height-panel")).toContainText("Bar at 1.50");
  await shot(page, "highjump");

  // Asha clears first time; Bina fails three times and is out.
  await page.getByTestId("height-101-clear").click({ force: true });
  await page.waitForTimeout(150);
  for (let i = 0; i < 3; i++) {
    await page.getByTestId("height-102-fail").click({ force: true });
    await page.waitForTimeout(150);
  }

  // The card shows the attempts, not just the best.
  await expect(page.getByTestId("height-101-150")).toContainText("O");
  await expect(page.getByTestId("height-102-150")).toContainText("XXX");
  await expect(page.getByTestId("placing-102")).toContainText("NH");
  // Out of the competition: no longer offered at the bar.
  await expect(page.getByTestId("height-102-clear")).toHaveCount(0);
});

test("the countback separates two athletes on the same height", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/athletics/new");
  await page.getByTestId("event-high_jump").click({ force: true });
  await page.getByTestId("heights").fill("150");
  await page.getByTestId("field-list").fill("101 Asha\n102 Bina");
  await create(page);
  await start(page);

  // Both clear 1.50, but Bina needed a second attempt — so Asha wins on countback.
  await page.getByTestId("height-102-fail").click({ force: true });
  await page.waitForTimeout(150);
  await page.getByTestId("height-101-clear").click({ force: true });
  await page.waitForTimeout(150);
  await page.getByTestId("height-102-clear").click({ force: true });
  await page.waitForTimeout(150);

  const rows = page.getByTestId("result-table").locator("tbody tr");
  await expect(rows.nth(0)).toContainText("Asha");
  await expect(rows.nth(1)).toContainText("Bina");
  await expect(page.getByTestId("height-102-150")).toContainText("XO");
});

test("undo takes the last mark back out of the result", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "100m", "101 Asha");
  await create(page);
  await start(page);

  await page.getByTestId("pick-101").click({ force: true });
  await page.getByTestId("time-input").fill("12.34");
  await page.getByTestId("save-time").click({ force: true });
  await page.waitForTimeout(150);
  await expect(page.getByTestId("placing-101")).toContainText("12.34");

  await confirmTap(page, "athletics-undo");
  await page.waitForTimeout(200);
  await expect(page.getByTestId("placing-101")).not.toContainText("12.34");
});

test("an athletics event is on the home list and findable by an athlete's name", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newEvent(page, "200m");
  await create(page);
  await start(page);

  await page.getByTestId("pick-101").click({ force: true });
  await page.getByTestId("time-input").fill("24.80");
  await page.getByTestId("save-time").click({ force: true });
  await page.waitForTimeout(150);

  await page.goto("/");
  await expect(page.getByTestId("live-now")).toContainText("200 m");
  await expect(page.getByTestId("live-now")).toContainText("Asha");
  await shot(page, "home");

  // Searching by the athlete's name finds the event she is in.
  await page.goto("/search");
  await page.getByTestId("search-input").fill("Chitra");
  await page.waitForTimeout(400);
  await expect(page.locator("body")).toContainText("200 m");
});
