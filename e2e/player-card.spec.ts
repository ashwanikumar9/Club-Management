import { expect, test } from "@playwright/test";
import { createMatch, shotter, signIn, startPlay } from "./helpers";

const shot = shotter("player-card");

/**
 * The player card's record, split by level.
 *
 * With no verified organisers on the platform, every result must land in the Club row and be
 * labelled self-reported. That is the honest state today, and the card has to say so rather than
 * presenting a number as if a federation stood behind it.
 */
test("a played match appears in the Club row, marked self-reported", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");
  await createMatch(page, "Riya", "Karan");
  await startPlay(page);

  // Close it as a walkover so there is a completed result without 42 taps.
  await page.getByRole("button", { name: /close match early/i }).click({ force: true });
  await page.getByText(/Walkover, Riya wins/).first().click({ force: true });
  await page.getByRole("button", { name: /^close match$/i }).click({ force: true });
  await page.waitForTimeout(600);

  await page.goto("/players");
  await page.getByText("Riya").first().click();
  await page.waitForURL(/\/players\/.+/, { timeout: 15000 });

  const table = page.getByTestId("record-level");
  await expect(table).toBeVisible();
  await expect(table).toContainText("Club");
  await expect(table).toContainText("self-reported");
  await expect(table).toContainText("All");
  // No verified level exists, so no row above club may appear.
  await expect(table).not.toContainText("State");
  await expect(table).not.toContainText("National");
  await shot(page, "record-by-level");

  await expect(page.getByTestId("level-note")).toContainText(/self-reported/i);
  await expect(page.getByTestId("level-note")).toContainText(/cannot be edited/i);
});

test("the record columns are the ones a reader expects", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");
  await createMatch(page, "Meera", "Ravi");
  await startPlay(page, "Meera");
  await page.getByRole("button", { name: /close match early/i }).click({ force: true });
  await page.getByText(/Walkover, Meera wins/).first().click({ force: true });
  await page.getByRole("button", { name: /^close match$/i }).click({ force: true });
  await page.waitForTimeout(600);

  await page.goto("/players");
  await page.getByText("Meera").first().click();
  await page.waitForURL(/\/players\/.+/, { timeout: 15000 });

  const table = page.getByTestId("record-level");
  for (const column of ["Pld", "W", "L", "Win%", "Games", "Points", "Titles", "Form"]) {
    await expect(table).toContainText(column);
  }
  await shot(page, "columns");
});
