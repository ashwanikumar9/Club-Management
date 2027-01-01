/**
 * The scheduling an event actually needs: a fixture that knows when, where and who runs it, a
 * warning when the schedule contradicts itself, and paperwork an organiser can hand in.
 */
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

async function addTeam(page: Page, name: string, player: string, mobile: string) {
  await page.getByRole("button", { name: /^Entries \(\d+\)$/ }).click({ force: true });
  await page.getByLabel(/^team name$/i).fill(name);
  await page.getByLabel(/^Player 1 name$/).fill(player);
  await page.getByLabel(/^Player 1 mobile$/).fill(mobile);
  await page.getByRole("button", { name: /^Add team$/ }).click();
  await expect(page.getByText(name).first()).toBeVisible({ timeout: 15000 });
}

async function addFixture(page: Page, a: string, b: string, time: string, court: string, ref: string) {
  await page.getByTestId("add-match").click({ force: true });
  await page.getByTestId("fixture-a").selectOption({ label: a });
  await page.getByTestId("fixture-b").selectOption({ label: b });
  await page.getByTestId("fixture-date").fill("2026-12-20");
  await page.getByTestId("fixture-time").fill(time);
  await page.getByTestId("fixture-venue").fill("Patliputra Hall");
  await page.getByTestId("fixture-court").fill(court);
  await page.getByTestId("fixture-referee").fill(ref);
  await page.getByTestId("add-fixture").click({ force: true });
  await page.waitForTimeout(250);
}

/** A three-team kabaddi league with its entries in, ready for fixtures. */
async function league(page: Page) {
  await page.goto("/");
  await signIn(page);
  await page.goto("/tournaments/new");
  await page.getByRole("button", { name: /^Kabaddi$/i }).first().click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("District Kabaddi League");
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^league$/i }).click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /create tournament/i }).click();
  await page.waitForURL(/\/tournaments\/[^/]+$/, { timeout: 15000 });
  await addTeam(page, "Eagles", "Ravi", "9000000091");
  await addTeam(page, "Hawks", "Amit", "9000000092");
  await addTeam(page, "Lions", "Sunil", "9000000093");
  await page.getByTestId("start-fixtures").click({ force: true });
  await page.waitForTimeout(400);
  await page.getByRole("button", { name: /^Fixtures$/ }).click({ force: true });
}

test("a clash is named before the fixture is added, and after", async ({ page }) => {
  await league(page);
  await addFixture(page, "Eagles", "Hawks", "10:00", "Mat 1", "R. Venkatesh");

  // Filling in a second fixture at the same minute warns while the form is still open.
  await page.getByTestId("add-match").click({ force: true });
  await page.getByTestId("fixture-a").selectOption({ label: "Eagles" });
  await page.getByTestId("fixture-b").selectOption({ label: "Lions" });
  await page.getByTestId("fixture-date").fill("2026-12-20");
  await page.getByTestId("fixture-time").fill("10:00");
  await page.getByTestId("fixture-court").fill("Mat 1");
  const warning = page.getByTestId("add-clash");
  await expect(warning).toContainText("Eagles are down for 2 matches at 10:00.");
  await expect(warning).toContainText("Mat 1 has 2 matches on it at 10:00.");

  // Moving it an hour later clears the warning rather than needing the form reopened.
  await page.getByTestId("fixture-time").fill("11:00");
  await expect(warning).toHaveCount(0);
});

test("the schedule lists its clashes, and flags the rows they are in", async ({ page }) => {
  await league(page);
  await addFixture(page, "Eagles", "Hawks", "10:00", "Mat 1", "R. Venkatesh");
  await addFixture(page, "Lions", "Eagles", "11:00", "Mat 1", "S. Kumar");
  await addFixture(page, "Hawks", "Lions", "11:00", "Mat 2", "S. Kumar");

  await page.getByRole("button", { name: /^Schedule$/ }).click({ force: true });
  const clashes = page.getByTestId("clashes");
  await expect(clashes).toContainText("2 clashes");
  await expect(clashes).toContainText("Lions are down for 2 matches at 11:00.");
  await expect(clashes).toContainText("S. Kumar is refereeing 2 matches at 11:00.");
  // Two different mats at the same time is not a clash.
  await expect(clashes).not.toContainText("Mat 2");
  // And the rows themselves carry it, where the fixing happens.
  await expect(page.locator('[data-testid^="clash-"]').first()).toContainText(/2 matches at/);
});

test("the printable sheets carry the time, court, referee and result", async ({ page }) => {
  await league(page);
  await addFixture(page, "Eagles", "Hawks", "10:00", "Mat 1", "R. Venkatesh");
  await addFixture(page, "Lions", "Eagles", "11:00", "Mat 2", "S. Kumar");

  await page.getByRole("button", { name: /^Schedule$/ }).click({ force: true });
  await page.getByTestId("print-link").click();
  await page.waitForURL(/\/print$/, { timeout: 15000 });

  const order = page.getByTestId("sheet-body-order");
  await expect(order).toContainText("District Kabaddi League");
  await expect(order).toContainText("Order of play");
  await expect(order).toContainText("Sun, 20 Dec");
  await expect(order).toContainText("Patliputra Hall · Mat 1");
  await expect(order).toContainText("R. Venkatesh");
  await expect(order).toContainText("Eagles");

  // The result sheet is the same fixtures with the score column left blank to write in.
  await page.getByTestId("sheet-results").click();
  const results = page.getByTestId("sheet-body-results");
  await expect(results).toContainText("Result sheet");
  await expect(results).toContainText("Score");
  await expect(results).toContainText("R. Venkatesh");

  // And the standings sheet has a row per team.
  await page.getByTestId("sheet-standings").click();
  const standings = page.getByTestId("sheet-body-standings");
  await expect(standings).toContainText("Standings");
  await expect(standings).toContainText("Eagles");
  await expect(standings).toContainText("Hawks");
  await expect(standings).toContainText("Lions");
});

test("the print page says so when there is nothing to print", async ({ page }) => {
  await league(page);
  await page.getByRole("button", { name: /^Schedule$/ }).click({ force: true });
  await page.getByTestId("print-link").click();
  await page.waitForURL(/\/print$/, { timeout: 15000 });
  await expect(page.getByTestId("sheet-body-order")).toContainText(/No fixtures have been added yet/);
});
