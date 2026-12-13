import { expect, test } from "@playwright/test";
import { shotter, signIn, signOut } from "./helpers";

const shot = shotter("privacy");
const ORGANISER = "+919876543210";

/**
 * Public pages must not publish the organiser's contact.
 *
 * Tournament, meet, tie and team pages are shareable links, and they were rendering the organiser's
 * mobile number in full while player contacts were carefully masked. This test is the regression
 * guard for that.
 */
test("a tournament page does not show the organiser's mobile number in full", async ({ page }) => {
  await page.goto("/");
  await signIn(page, ORGANISER);

  await page.getByText("+ Tournament").click();
  await page.getByRole("button", { name: /badminton/i }).first().click({ force: true });
  await page.getByRole("button", { name: /club night/i }).first().click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("Privacy Check Cup");
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^knockout$/i }).click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /create tournament/i }).click();
  await page.waitForURL(/\/tournaments\/[^/]+$/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: /Privacy Check Cup/ })).toBeVisible({ timeout: 15000 });

  // The organiser is looking at their own event, so they see "you" rather than a masked number.
  const own = await page.textContent("body");
  expect(own).not.toContain(ORGANISER);
  await shot(page, "organiser-view");

  // A different signed-in person sees a masked hint and never the digits.
  const other = await page.context().newPage();
  await other.goto(page.url());
  await signOut(other);
  await other.waitForTimeout(1200);
  // Prove the sign-out actually worked, or the assertions below pass for the wrong reason.
  await expect(other.getByRole("button", { name: /^sign in$/i }).first()).toBeVisible();
  const seen = await other.textContent("body");
  expect(seen).not.toContain(ORGANISER);
  expect(seen).not.toMatch(/\+91\d{10}/);
  await other.screenshot({ path: "artifacts/screenshots/privacy-02-visitor-view.png" });
  await other.close();
});
