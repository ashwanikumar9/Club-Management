import { expect, test, type Page } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("khokho-tournament");

/**
 * A kho-kho tournament end to end, as far as a played fixture.
 *
 * This exists because of a bug it would have caught. The tournament page built its view of the data
 * from the rally matches and ties only, leaving out the collections kabaddi and kho-kho live in. The
 * fixtures still rendered, so nothing looked broken — but every one of them reported "no result",
 * which meant no link to the scorer, an empty points table and an empty bracket for the whole event.
 * The existing kabaddi tournament test stopped at creating the tournament, which is why it survived.
 *
 * So the assertion that matters here is the dull one: the fixture leads somewhere.
 */

async function addTeam(page: Page, name: string, player: string, mobile: string) {
  // Entries live behind their own tab on the tournament page.
  await page.getByRole("button", { name: /^Entries \(\d+\)$/ }).click({ force: true });
  await page.getByLabel(/^team name$/i).fill(name);
  await page.getByLabel(/^Player 1 name$/).fill(player);
  await page.getByLabel(/^Player 1 mobile$/).fill(mobile);
  await page.getByRole("button", { name: /^Add team$/ }).click();
  await expect(page.getByText(name).first()).toBeVisible({ timeout: 15_000 });
}

test("a kho-kho tournament's fixture leads to the kho-kho scorer", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");

  await page.getByText("+ Tournament").click();
  await page.getByRole("button", { name: /kho-kho/i }).first().click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("Bihar Kho-Kho Cup");
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^league$/i }).click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();

  // Kho-kho shows its own rules summary rather than rally games and sets.
  await expect(page.getByText(/9 a side/).first()).toBeVisible();
  await shot(page, "khokho-rules");

  await page.getByRole("button", { name: /create tournament/i }).click();
  await page.waitForURL(/\/tournaments\/[^/]+$/, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: /Bihar Kho-Kho Cup/ })).toBeVisible({ timeout: 15_000 });
  // The header must describe kho-kho, not kabaddi: it used to fall through to the kabaddi
  // description for every non-rally sport, so it claimed a bonus line and a super tackle.
  await expect(page.getByText(/9 a side/).first()).toBeVisible();
  await expect(page.getByText(/super tackle/)).toHaveCount(0);

  await addTeam(page, "Maharashtra", "Ramji", "9000000081");
  await addTeam(page, "Railways", "Nasir", "9000000082");
  await shot(page, "entries");

  // A league no longer invents its own round-robin: the organiser adds each fixture, with the
  // time, ground and referee they decided on.
  await page.getByTestId("start-fixtures").click({ force: true });
  await page.getByRole("button", { name: /^Fixtures$/ }).click({ force: true });
  await page.getByTestId("add-match").click({ force: true });
  await page.getByTestId("fixture-a").selectOption({ label: "Maharashtra" });
  await page.getByTestId("fixture-b").selectOption({ label: "Railways" });
  await page.getByTestId("fixture-time").fill("10:30");
  await page.getByTestId("fixture-venue").fill("Patliputra Hall");
  await page.getByTestId("fixture-referee").fill("R. Venkatesh");
  await page.getByTestId("add-fixture").click({ force: true });
  await expect(page.getByText(/0 of 1 matches finished/)).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Patliputra Hall/).first()).toBeVisible();
  await expect(page.getByText(/Referee: R. Venkatesh/).first()).toBeVisible();
  await shot(page, "fixtures");

  // The bug in one assertion: without the kho-kho collection in the page's data the fixture card
  // renders with no link at all, so there is no way to reach the match from the tournament.
  const fixture = page.locator('a[href^="/khokho/"]').first();
  await expect(fixture).toBeVisible({ timeout: 15_000 });

  await fixture.click();
  await page.waitForURL(/\/khokho\/[^/]+$/, { timeout: 15_000 });
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 1 of 4");
  await shot(page, "fixture-opened");
});
