import { expect, test } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("smoke");

test("home page renders in prototype mode", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText(/khelfolio/i).first()).toBeVisible();
  await shot(page, "home");
});

test("a signed-in person can open the match wizard", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await shot(page, "signed-in");
  await page.getByTestId("new-match").click();
  await expect(page).toHaveURL(/\/matches\/new/);
  await shot(page, "new-match");
});
