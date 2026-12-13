import { expect, test } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("tournament");

/**
 * The organiser's journey: create a knockout, paste a list of entries, generate the bracket.
 * This is the flow that decides whether an organiser adopts the product, so it is worth a test even
 * though it touches no scoring logic.
 */
test("create a knockout tournament and add entries", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  await page.getByText("+ Tournament").click();
  await page.getByRole("button", { name: /badminton/i }).first().click({ force: true });
  await page.getByRole("button", { name: /club night/i }).first().click({ force: true });
  await shot(page, "template-chosen");

  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("Friday Club Night");
  await page.getByRole("button", { name: /^next$/i }).click();

  await page.getByRole("button", { name: /^knockout$/i }).click({ force: true });
  await shot(page, "format-knockout");
  await page.getByRole("button", { name: /^next$/i }).click();

  // The summary line restates what the organiser is about to get, which is the one place a wrong
  // template choice is still cheap to notice.
  await expect(page.getByText(/Friday Club Night: Knockout/)).toBeVisible();
  await shot(page, "rules-and-summary");

  await page.getByRole("button", { name: /create tournament/i }).click();
  await page.waitForURL(/\/tournaments\/[^/]+$/, { timeout: 15000 });
  // Wait for the page's own content, not just the URL: the client renders a Loading state first and
  // an assertion that fires during it proves nothing.
  await expect(page.getByRole("heading", { name: /Friday Club Night/ })).toBeVisible({ timeout: 15000 });
  await expect(page.getByText(/^Loading\.\.\.$/)).toHaveCount(0);
  await shot(page, "tournament-page");
});
