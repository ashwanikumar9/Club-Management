import { expect, test } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("check");

test("the pre-event check tells a signed-out person what is wrong", async ({ page }) => {
  await page.goto("/check");
  await expect(page.getByTestId("check-signin")).toContainText("Sign in from the top right");
  await expect(page.getByTestId("check-summary")).toContainText("Not ready");
  await shot(page, "signed-out");
});

test("the pre-event check passes once signed in", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/check");

  await expect(page.getByTestId("check-signin")).toContainText("scoring access");
  await expect(page.getByTestId("check-storage")).toContainText("survives a reload");
  // In prototype mode the database line is a warning by design, not a failure.
  await expect(page.getByTestId("check-database")).toContainText("Prototype mode");
  await expect(page.getByTestId("check-summary")).toContainText("Usable, with the warnings");
  await shot(page, "signed-in");
});

test("the check reports a failure when storage is blocked", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  // Simulate private browsing, where setItem throws. This is the case that silently loses a match,
  // so the check has to catch it rather than assume storage works.
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        return {
          setItem() {
            throw new DOMException("QuotaExceededError");
          },
          getItem: () => null,
          removeItem() {},
        };
      },
    });
  });
  await page.goto("/check");
  await expect(page.getByTestId("check-storage")).toContainText("private browsing");
  await expect(page.getByTestId("check-summary")).toContainText("Not ready");
  await shot(page, "storage-blocked");
});

test("the pre-event check is reachable from the side menu", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /menu/i }).click();
  await page.getByRole("link", { name: /pre-event check/i }).click();
  await expect(page).toHaveURL(/\/check$/);
  await expect(page.getByRole("heading", { name: /pre-event check/i })).toBeVisible();
});
