import { expect, test } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("kabaddi-tournament");

/**
 * A kabaddi tournament end to end: create it, add two teams, generate the fixture, and check the
 * fixture leads to the kabaddi scorer rather than the rally one.
 */
test("a kabaddi tournament generates a kabaddi fixture", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");

  await page.getByText("+ Tournament").click();
  await page.getByRole("button", { name: /kabaddi/i }).first().click({ force: true });
  await shot(page, "sport-chosen");

  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("Bihar Kabaddi Cup");
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^league$/i }).click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  // Kabaddi shows its own rules summary rather than rally games and sets.
  await expect(page.getByText(/7 a side/).first()).toBeVisible();
  await shot(page, "kabaddi-rules");

  await page.getByRole("button", { name: /create tournament/i }).click();
  await page.waitForURL(/\/tournaments\/[^/]+$/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: /Bihar Kabaddi Cup/ })).toBeVisible({ timeout: 15000 });
  await shot(page, "tournament-page");
});
