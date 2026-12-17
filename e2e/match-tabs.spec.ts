/**
 * The tabbed match page, across sports.
 *
 * The tab sets deliberately differ — football has Lineups, kabaddi has Raids, kho-kho has Turns,
 * and the rally sports have Points — so the thing worth testing is not that they match, but that
 * each sport's own set is there and carries what it claims to.
 */
import { expect, test, type Page } from "@playwright/test";
import { createMatch, shotter, signIn } from "./helpers";

const shot = shotter("match-tabs");

async function tabs(page: Page): Promise<string[]> {
  // Wait for the strip to render before reading it: an empty array is otherwise indistinguishable
  // from a sport with no tabs at all.
  await expect(page.getByTestId("tab-info")).toBeVisible();
  return page.locator('[role="tab"][data-testid^="tab-"]').allInnerTexts();
}

test("football: info, summary, commentary, stats, lineups", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill("Bihar FC");
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("squad-a").fill("1 Gurpreet\n9 Sunil\n7 Manvir");
  await page.getByTestId("squad-b").fill("1 Amrinder\n11 Chhetri");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 15000 });

  // Before a ball is kicked the page opens on Info, because there is nothing else to read yet.
  expect(await tabs(page)).toEqual(["Info", "Summary", "Commentary", "Stats", "Lineups"]);
  await expect(page.getByTestId("info-tab")).toBeVisible();

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("toss-won-B").click({ force: true });
  await page.getByTestId("officials-toggle").click({ force: true });
  await page.getByTestId("official-referee").fill("R. Venkatesh");
  await page.getByTestId("official-assistants").fill("S. Kumar, A. Das");
  await page.getByTestId("official-matchNumber").fill("Match 12");
  await page.getByTestId("officials-save").click({ force: true });

  await page.getByTestId("tab-info").click();
  await expect(page.getByTestId("info-officials")).toContainText("R. Venkatesh");
  await expect(page.getByTestId("info-officials")).toContainText("S. Kumar, A. Das");
  await expect(page.getByTestId("info-details")).toContainText("Match 12");
  // Winning the toss and kicking off are two different facts, and the sentence says so.
  await expect(page.getByTestId("info-toss")).toContainText("Jharkhand FC won the toss");
  await expect(page.getByTestId("info-toss")).toContainText("Bihar FC kicked off");
  await shot(page, "info");

  await page.getByTestId("start-football").click({ force: true });
  // Kicking off moves the page to commentary on its own.
  await expect(page.getByTestId("panel-commentary")).toBeVisible();

  await page.getByTestId("panel-goal").click();
  await page.getByTestId("side-A").click();
  await page.getByTestId("scorer-picker").getByRole("button", { name: /Sunil/ }).click({ force: true });
  await page.getByTestId("assist-picker").getByRole("button", { name: /Manvir/ }).click({ force: true });
  await page.getByTestId("record-goal").click();
  await page.waitForTimeout(200);

  await page.getByTestId("tab-summary").click();
  await expect(page.getByTestId("summary-events")).toContainText("Sunil");
  await expect(page.getByTestId("summary-events")).toContainText("Manvir");
  await expect(page.getByTestId("summary-awards")).toContainText(/Top scorer/i);
  await shot(page, "summary");

  await page.getByTestId("tab-stats").click();
  await expect(page.getByTestId("team-stats")).toContainText("Goals");
  await expect(page.getByTestId("scorecard-A")).toContainText("Sunil");
  await shot(page, "stats");

  await page.getByTestId("tab-lineups").click();
  await expect(page.getByTestId("lineup-side-A")).toContainText("Gurpreet");
  await expect(page.getByTestId("lineup-side-B")).toContainText("Amrinder");
  await shot(page, "lineups");
});

test("kabaddi has a Raids tab with every raid in order", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");
  await page.getByTestId("squad-a").fill("7 Pardeep\n1 Mohit");
  await page.getByTestId("squad-b").fill("9 Deepak\n3 Surjeet");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });

  expect(await tabs(page)).toEqual(["Info", "Summary", "Commentary", "Raids", "Scorecard", "Squads"]);

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });
  await page.getByTestId("touches-2").click({ force: true });
  await page.getByTestId("raider-picker").getByRole("button", { name: /Pardeep/ }).click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await page.waitForTimeout(200);

  await page.getByTestId("tab-raids").click();
  await expect(page.getByTestId("raid-list")).toContainText("Pardeep");
  await expect(page.getByTestId("raid-list")).toContainText("2 touches");
  await shot(page, "kabaddi-raids");

  await page.getByTestId("tab-scorecard").click();
  await expect(page.getByTestId("raiding-A")).toContainText("Pardeep");
  await expect(page.getByTestId("defending-B")).toContainText("Deepak");
});

test("kho-kho has a Turns tab that opens turn by turn", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/khokho/new");
  await page.getByTestId("team-a").fill("Maharashtra");
  await page.getByTestId("team-b").fill("Odisha");
  await page.getByTestId("squad-a").fill("5 Ramji\n3 Aniket");
  await page.getByTestId("squad-b").fill("8 Suraj\n2 Nikhil");
  await page.getByTestId("create-khokho").click();
  await page.waitForURL(/\/khokho\/.+\/score/, { timeout: 15000 });

  expect(await tabs(page)).toEqual(["Info", "Summary", "Commentary", "Turns", "Scorecard", "Squads"]);
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-khokho").click({ force: true });

  await page.getByTestId("tab-turns").click();
  await expect(page.getByTestId("turn-1")).toContainText("Maharashtra chasing");
  await shot(page, "khokho-turns");
});

test("a rally match has Points rather than lineups", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await createMatch(page);

  expect(await tabs(page)).toEqual(["Info", "Summary", "Commentary", "Points", "Players"]);
  await page.getByTestId("tab-info").click();
  await expect(page.getByTestId("info-details")).toContainText("Badminton");
  await shot(page, "rally-info");

  await page.getByTestId("tab-players").click();
  await expect(page.getByTestId("players-A")).toContainText("Riya");
});

test("the match reads the same whichever side you support", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");
  await page.getByTestId("squad-a").fill("7 Pardeep\n1 Mohit");
  await page.getByTestId("squad-b").fill("9 Maninder\n3 Surjeet");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });

  const raid = async (raider: string, touches: number, out = false, tackler?: string) => {
    await page.getByTestId("raider-picker").getByRole("button", { name: new RegExp(raider) }).click({ force: true });
    if (tackler) {
      await page.getByTestId("tackler-picker").getByRole("button", { name: new RegExp(tackler) }).click({ force: true });
    }
    await page.getByTestId(`touches-${touches}`).click({ force: true });
    await page.getByTestId(out ? "raider-out" : "raider-safe").click({ force: true });
    await page.waitForTimeout(150);
  };
  await raid("Pardeep", 2);
  await raid("Maninder", 0, true, "Mohit");
  await raid("Pardeep", 1);

  await page.getByTestId("tab-raids").click();
  const raids = page.getByTestId("raid-list");
  // Every point names the team that earned it, so nothing has to be read as "plus" or "minus".
  await expect(raids).toContainText("2 raid points to Patna Pirates (Pardeep)");
  await expect(raids).toContainText("1 tackle point to Patna Pirates (Mohit)");
  await expect(raids).not.toContainText("+2");
  await expect(raids).not.toContainText("−1");
  await shot(page, "neutral-raids");

  // And the observations are counts, not verdicts on either side.
  await page.getByTestId("tab-summary").click();
  const insights = page.getByTestId("summary-insights");
  await expect(insights).toBeVisible();
  await expect(insights).not.toContainText(/dominant|struggling|poor display|under pressure/i);
  await shot(page, "insights");
});
