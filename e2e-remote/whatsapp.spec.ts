import { expect, test } from "@playwright/test";
import { shotter } from "./helpers";

const shot = shotter("remote-whatsapp");

/**
 * Choosing WhatsApp or SMS for a phone code.
 *
 * WhatsApp is the default because sending an SMS to an Indian number needs DLT registration with
 * TRAI, which most clubs will never have. The other half of this is the error: Supabase answers
 * "Unsupported phone provider" when no provider is configured, which a player reads as "my number
 * is wrong" — they then retype a perfectly good number and fail again.
 */
test("a phone sign-in offers WhatsApp first and explains when it is not switched on", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: /^sign in$/i }).click();

  const picker = page.getByTestId("channel-picker");
  await expect(picker).toBeVisible();
  // WhatsApp is pre-selected.
  await expect(page.getByTestId("channel-whatsapp")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("channel-sms")).toHaveAttribute("aria-pressed", "false");
  await expect(page.getByText(/code on WhatsApp/i)).toBeVisible();
  await shot(page, "whatsapp-default");

  // Ask for a WhatsApp code with no provider configured.
  await page.getByPlaceholder(/Mobile number/i).first().fill("9876543210");
  await page.getByRole("button", { name: /send code/i }).click();

  const message = page.getByText(/aren't switched on|isn't switched on/i);
  await expect(message).toBeVisible({ timeout: 20_000 });
  // The player must not be told their number is unsupported or wrong.
  await expect(page.getByText(/Unsupported phone provider/i)).toHaveCount(0);
  await shot(page, "whatsapp-not-configured");

  // Switching to SMS points back at the routes that do work.
  await page.getByTestId("channel-sms").click({ force: true });
  await expect(page.getByTestId("channel-sms")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText(/text you a one-time code/i)).toBeVisible();
  await shot(page, "sms-selected");

  // Email remains available and says nothing about channels.
  await page.getByRole("button", { name: /use email instead/i }).click();
  await expect(page.getByTestId("channel-picker")).toHaveCount(0);
  await expect(page.getByText(/email you a one-time code/i)).toBeVisible();
  await shot(page, "email-fallback");
});
