import { expect, type Page } from "@playwright/test";

/**
 * Screenshots are numbered per journey so that the folder reads in order, which is how they are meant
 * to be reviewed: as a filmstrip of the flow rather than a bag of images.
 */
export function shotter(prefix: string) {
  let n = 0;
  return async (page: Page, name: string) => {
    n += 1;
    // Never photograph a loading state. A passing test with a "Loading…" screenshot is worse than no
    // screenshot: it looks like evidence and is not. This caught a real case on the tournament page,
    // where the assertion matched before the client had finished rendering.
    await page
      .getByText(/^Loading\.\.\.$/)
      .waitFor({ state: "detached", timeout: 15_000 })
      .catch(() => undefined);
    const file = `artifacts/screenshots/${prefix}-${String(n).padStart(2, "0")}-${name}.png`;
    await page.screenshot({ path: file });
    return file;
  };
}

/** Signs in. Prototype mode accepts any identity without verification. */
export async function signIn(page: Page, identity = "+919876543210", name = "Coach Rao") {
  await page.getByRole("button", { name: /^sign in$/i }).first().click();
  await page.getByPlaceholder(/mobile number, email or username/i).fill(identity);
  await page.getByRole("button", { name: /^sign in$/i }).last().click();
  // Somebody who comes in by number is asked their name the first time. "@asha" has said hers.
  const form = page.getByTestId("profile-form");
  const named = page.getByRole("button", { name: /^signed in as /i });
  await expect(form.or(named).first()).toBeVisible();
  if (await form.isVisible()) {
    await form.getByLabel("Your name").fill(name);
    await form.getByRole("button", { name: /^save$/i }).click();
  }
  await expect(named).toBeVisible();
  await page.waitForTimeout(300);
}

/**
 * Nothing on the page gives away a number, an email, or the meaningless id records use for a person.
 *
 * `mine` is the number or email of whoever is looking: they may see their own.
 */
export async function nothingPrivate(page: Page, mine = "") {
  const text = (await page.locator("body").innerText()).replaceAll(mine || "\u0000", "");
  expect(text, page.url()).not.toMatch(/\+\d{8,15}|\+\d{1,3} \d{5} ?\d{5}/);
  expect(text, page.url()).not.toMatch(/[^\s@•(]+@[^\s@]+\.[a-z]{2,}/i);
  expect(text, page.url()).not.toMatch(/\bu_[a-z0-9]{6,}/);
}

/** Creates a badminton singles match and returns its id. Player mobiles are required by the form. */
export async function createMatch(page: Page, a = "Riya", bName = "Karan") {
  // By test id rather than by the visible words: renaming these tiles once broke 17 tests.
  await page.getByTestId("new-match").click();
  await page.getByRole("button", { name: /badminton/i }).first().click();
  await page.getByRole("button", { name: /next: players/i }).click();
  const names = page.getByPlaceholder("Name");
  await names.nth(0).fill(a);
  await names.nth(1).fill(bName);
  const mobiles = page.getByPlaceholder(/Mobile number \(or email\)/);
  await mobiles.nth(0).fill("9000000011");
  await mobiles.nth(1).fill("9000000012");
  await page.getByRole("button", { name: /create match & start scoring/i }).click();
  await page.waitForURL(/\/matches\/.+\/score/, { timeout: 15000 });
  return page.url().match(/matches\/([^/]+)\//)![1];
}

/** Records the toss and starts play. */
export async function startPlay(page: Page, winner = "Riya") {
  await page.getByRole("button", { name: new RegExp(`^${winner}$`) }).first().click({ force: true });
  await page.getByRole("button", { name: /save toss/i }).click();
  await page.getByRole("button", { name: /^start match$/i }).click();
  await page.waitForTimeout(500);
}

/**
 * Signs out by clearing the stored identity.
 *
 * The key lives in both sessionStorage and localStorage (`store.ts` reads session first, then local),
 * so clearing one leaves the person signed in. An earlier version of these tests cleared the wrong
 * key entirely and passed without ever signing anyone out, which is the kind of test that is worse
 * than none.
 */
export async function signOut(page: Page) {
  await page.evaluate(() => {
    sessionStorage.removeItem("cm.user.v1");
    localStorage.removeItem("cm.user.v1");
  });
  await page.reload();
  await page.waitForTimeout(300);
}

/**
 * Taps a control that asks for a second tap before it acts.
 *
 * Closing a match, ending a half and starting a shootout all arm on the first tap and run on the
 * second, so a scorer cannot end a match with a stray thumb. Tests go through the same two taps a
 * person does, rather than reaching past the confirmation.
 */
export async function confirmTap(page: Page, testid: string) {
  const button = page.getByTestId(testid);
  await button.click({ force: true });
  await expect(button).toContainText(/Tap again/i);
  await button.click({ force: true });
}
