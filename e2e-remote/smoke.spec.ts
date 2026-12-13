import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal } from "./helpers";

const shot = shotter("remote-smoke");

test("the app comes up in remote mode and recognises a real session", async ({ page }) => {
  await signInForReal(page, SCORER_A);
  await page.goto("/");
  // The badge only says "live" when the Supabase env vars are present and a client was built.
  await expect(page.getByTitle("Connected to the database")).toBeVisible();
  // And the header must show the signed-in person rather than a Sign in button.
  await expect(page.getByRole("button", { name: /^sign in$/i })).toHaveCount(0);
  await shot(page, "signed-in");
});
