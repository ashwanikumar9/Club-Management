import { expect, test } from "@playwright/test";
import { createMatch, shotter, signIn, startPlay } from "./helpers";

const shot = shotter("search");

/**
 * The search box answering "when does Riya play next" without the person having to guess which page
 * to open.
 */
test("search finds a live match, a player and a team, and filters narrow it", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");

  // Something to find: a live badminton match between Riya and Karan.
  await createMatch(page, "Riya", "Karan");
  await startPlay(page);
  await page.locator("button").filter({ hasText: /\+1Riya/ }).first().click({ force: true });

  await page.goto("/search");
  await shot(page, "empty-state");

  await page.getByTestId("search-input").fill("riya");
  const results = page.getByTestId("search-results");
  await expect(results).toBeVisible();
  await expect(results).toContainText("Riya v Karan");
  // A live match ranks first, because during an event that is almost always what is wanted.
  await expect(results.locator("li").first()).toContainText(/Live/);
  await shot(page, "found-riya");

  // A player card was created for Riya when the match was made, so she is findable too.
  await page.getByRole("button", { name: /^Players$/ }).click();
  await expect(results).toContainText("Riya");
  await shot(page, "filtered-players");

  // Narrowing to a sport she does not play empties the list.
  await page.getByRole("button", { name: /Everything/ }).click();
  await page.getByRole("button", { name: /Volleyball/ }).click();
  await expect(page.getByTestId("search-empty")).toBeVisible();
  await shot(page, "filtered-empty");
});

test("a search result navigates to its page", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");
  const id = await createMatch(page, "Meera", "Ravi");
  await startPlay(page, "Meera");

  await page.goto("/search");
  await page.getByTestId("search-input").fill("meera");
  await page.getByTestId("search-results").locator("a").first().click();
  await expect(page).toHaveURL(new RegExp(`/matches/${id}`));
});

test("search never matches on a contact", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");
  await createMatch(page, "Riya", "Karan");
  await startPlay(page);

  await page.goto("/search");
  // The player mobile numbers used when creating the match must not be a way to find anyone.
  await page.getByTestId("search-input").fill("9000000011");
  await expect(page.getByTestId("search-empty")).toBeVisible();
  await shot(page, "contact-not-searchable");
});

test("search is reachable from the side menu", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /menu/i }).click();
  await page.getByRole("link", { name: /^🔍 ?Search$|Search/ }).first().click();
  await expect(page).toHaveURL(/\/search$/);
});
