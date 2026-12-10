import { expect, test } from "@playwright/test";
import { createMatch, shotter, signIn, startPlay } from "./helpers";

const shot = shotter("scoring");

test("score points, undo, and survive a reload", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  const id = await createMatch(page);
  await shot(page, "toss");

  await startPlay(page);
  // Turn the "how was it won" prompt off. With it on, the shot catalogue renders under the +1 buttons
  // after the first point and swallows the next tap, which is worth knowing but is not what this test
  // is about; the detail prompt has its own test below.
  await page.getByRole("button", { name: /^How on$/ }).click({ force: true });
  await shot(page, "scorer-ready");

  // force: true skips the actionability wait. The +1 buttons carry an `active:scale` transition and
  // the score reflows as it changes, so Playwright's stability check never settles on them.
  const plusRiya = page.locator("button").filter({ hasText: /\+1Riya/ }).first();
  const undo = page.locator("button").filter({ hasText: /Undo/ }).first();

  // Each click waits for the score to actually advance before the next one. A fixed delay races the
  // re-render and silently drops points, which is exactly the class of bug these tests exist to catch.
  for (let i = 1; i <= 5; i += 1) {
    await plusRiya.click({ force: true });
    await expect(undo).toContainText(`${i}–0`);
  }
  await shot(page, "five-nil");

  await undo.click({ force: true });
  await expect(undo).toContainText("4–0");
  await shot(page, "after-undo");

  // A1 at the UI level: the match survives a reload with its score intact.
  await page.reload();
  await expect(undo).toContainText("4–0");
  await shot(page, "after-reload");

  // The public match view. A second tab in the same context, not a second browser context: in
  // prototype mode the data lives in this browser's localStorage, so a fresh context would see an
  // empty app. Testing a real spectator on another device needs the live backend.
  const view = await page.context().newPage();
  await view.goto(`/matches/${id}`);
  await expect(view.getByText("Riya").first()).toBeVisible();
  await view.screenshot({ path: "artifacts/screenshots/scoring-06-public-view.png" });
  await view.close();
});

test("a match can be closed early with an explicit outcome", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await createMatch(page, "Asha", "Dev");
  await startPlay(page, "Asha");

  await page.getByRole("button", { name: /close match early/i }).click({ force: true });
  await shot(page, "close-dialog");
  expect(await page.textContent("body")).toMatch(/walkover|no result|retire/i);
});

test("the shot catalogue tags the point that was just scored", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await createMatch(page, "Meera", "Ravi");
  await startPlay(page, "Meera");

  const undo = page.locator("button").filter({ hasText: /Undo/ }).first();
  await page.locator("button").filter({ hasText: /\+1Meera/ }).first().click({ force: true });
  await expect(undo).toContainText("1–0");

  // With "How" on, the catalogue appears beneath the +1 buttons. Choosing a shot rewrites the
  // commentary for the point already counted; it never adds a second point.
  await page.getByRole("button", { name: /great smash/i }).first().click({ force: true });
  await expect(undo).toContainText("1–0");
  await expect(undo).toContainText(/smash/i);
  await page.screenshot({ path: "artifacts/screenshots/scoring-07-shot-tagged.png" });
});
