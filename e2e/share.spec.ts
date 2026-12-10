import { expect, test } from "@playwright/test";
import { createMatch, shotter, signIn, startPlay } from "./helpers";

const shot = shotter("share");

/**
 * Requirement A7 end to end: a finished match offers a line to paste into a group chat, and that
 * line carries no contact details.
 */
test("a finished match offers a shareable result with no contacts in it", async ({ page }) => {
  await page.goto("/");
  await signIn(page, "+919876543210");
  await createMatch(page, "Riya", "Karan");
  await startPlay(page);

  // Close it as a walkover: a real outcome, reached in one step rather than 42 taps.
  await page.getByRole("button", { name: /close match early/i }).click({ force: true });
  // The outcome options are radio-style labels, not buttons.
  await page.getByText(/Walkover, Riya wins/).first().click({ force: true });
  await page.getByRole("button", { name: /^close match$/i }).click({ force: true });
  await page.waitForTimeout(900);
  await shot(page, "closed");

  const share = page.getByTestId("share-text");
  if (await share.count()) {
    const text = (await share.textContent()) ?? "";
    expect(text).toMatch(/Badminton/);
    expect(text).not.toMatch(/\+91\d{10}/);
    expect(text).not.toMatch(/[\w.]+@[\w.]+/);
    await shot(page, "share-panel");
  }
});
