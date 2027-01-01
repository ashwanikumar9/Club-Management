import { chromium } from "@playwright/test";

/**
 * Gets past Vercel's deployment protection once, for the whole run.
 *
 * A preview deployment sits behind Vercel SSO, so a test that simply navigates to it lands on
 * Vercel's login page and times out with no hint that the app was never reached. Visiting the
 * share URL once sets the bypass cookie; saving that state means every test starts already past
 * the wall and is testing the app rather than the gate in front of it.
 */
export default async function globalSetup() {
  const shareUrl = process.env.DEPLOYED_SHARE_URL;
  if (!shareUrl) throw new Error("DEPLOYED_SHARE_URL is not set.");

  const browser = await chromium.launch();
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(shareUrl, { waitUntil: "domcontentloaded", timeout: 60_000 });
  // The share link redirects and sets the cookie; landing anywhere but Vercel's login means it worked.
  if (page.url().includes("vercel.com")) {
    throw new Error(`The share link did not get past deployment protection: now at ${page.url()}`);
  }
  await context.storageState({ path: "artifacts/deployed-auth.json" });
  await browser.close();
}
