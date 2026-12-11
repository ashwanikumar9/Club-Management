import { expect, test } from "@playwright/test";
import { createMatch, shotter, signIn, signOut, startPlay } from "./helpers";

const shot = shotter("scorer-link");

/**
 * Requirement A5 end to end: the organiser copies one link, a volunteer opens it and can score.
 *
 * Both people share a browser context here, because prototype mode keeps data in localStorage. The
 * sign-in identity is still switched, so the access rules are genuinely exercised even though the
 * storage is shared.
 */
test("a volunteer joins a match through the scoring link", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");
  const id = await createMatch(page);
  await startPlay(page);

  const link = await page.getByTestId("scorer-link").textContent();
  expect(link).toMatch(/\/matches\/.+\/join\/[a-z0-9]+$/);
  await shot(page, "organiser-has-link");

  // Become a different person on the same device.
  await signOut(page);
  await page.goto(link!.replace(/^https?:\/\/[^/]+/, ""));
  await expect(page.getByText(/Sign in from the top right/)).toBeVisible();
  await shot(page, "signed-out-prompt");

  await signIn(page, "+919000000077");
  await page.goto(link!.replace(/^https?:\/\/[^/]+/, ""));
  await expect(page.getByTestId("join-scoring")).toBeVisible();
  await shot(page, "join-prompt");

  await page.getByTestId("join-scoring").click();
  await page.waitForURL(new RegExp(`/matches/${id}/score`), { timeout: 15000 });
  await shot(page, "scorer-screen");

  // Access, not control: the organiser is still the active scorer.
  const body = await page.textContent("body");
  expect(body).toMatch(/take over/i);
});

test("a wrong code is refused", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");
  const id = await createMatch(page);
  await startPlay(page);

  await signOut(page);
  await signIn(page, "+919000000078");
  await page.goto(`/matches/${id}/join/definitelywrongcode`);
  await page.getByTestId("join-scoring").click();
  await expect(page.getByText(/no longer valid/i)).toBeVisible();
  await shot(page, "wrong-code");
});
