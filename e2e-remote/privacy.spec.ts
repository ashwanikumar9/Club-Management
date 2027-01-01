import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-privacy");

const MOBILE_A = "9000000071";
const MOBILE_B = "9000000092";

/**
 * A public link must not carry anybody's mobile number.
 *
 * Mobile numbers are how this app identifies people, so they are threaded through squads, player
 * cards and the organiser field — which makes leaking one on a page anyone can open an easy mistake
 * to make and a hard one to notice. It has happened here before, on the tournament page. With a
 * real database the test is sharper than it can be locally: the spectator is a genuinely separate
 * browser that has never held this data, so anything it can see, it got from the server.
 */
test("no mobile number appears on any page a stranger can open", async ({ browser }) => {
  const owner = await browser.newContext();
  const ownerPage = await owner.newPage();
  await signInForReal(ownerPage, SCORER_A);

  await ownerPage.goto("/kabaddi/new");
  await ownerPage.getByPlaceholder(/Raiding team/).fill("Haryana Steelers");
  await ownerPage.getByPlaceholder(/Other team/).fill("UP Yoddhas");
  await ownerPage.getByTestId("squad-a").fill(`7 Pardeep ${MOBILE_A}`);
  await ownerPage.getByTestId("squad-b").fill(`9 Maninder ${MOBILE_B}`);
  await ownerPage.getByTestId("create-kabaddi").click();
  await ownerPage.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = ownerPage.url().split("/kabaddi/")[1].split("/")[0];

  await ownerPage.getByTestId("toss-A").click({ force: true });
  await expect(ownerPage.getByTestId("start-kabaddi")).toBeEnabled();
  await ownerPage.getByTestId("start-kabaddi").click({ force: true });
  await ownerPage.getByTestId("raider-picker").getByRole("button", { name: /Pardeep/ }).click({ force: true });
  await ownerPage.getByTestId("touches-2").click({ force: true });
  await ownerPage.getByTestId("raider-safe").click({ force: true });
  await waitForRow(ownerPage, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);

  // A stranger: separate browser, never signed in, nothing in storage.
  const stranger = await browser.newContext();
  const page = await stranger.newPage();

  const leaked: string[] = [];
  const check = async (path: string) => {
    await page.goto(path);
    await page.waitForTimeout(2500);
    const body = (await page.locator("body").textContent()) ?? "";
    for (const number of [MOBILE_A, MOBILE_B]) {
      if (body.includes(number)) leaked.push(`${path} shows ${number}`);
    }
    // The signed-in identity form is the one legitimate place a number can be typed, not displayed.
    if (/\+91\d{10}/.test(body)) leaked.push(`${path} shows a full +91 number`);
  };

  await check(`/kabaddi/${id}`);
  await check("/players");
  await check("/search");
  await shot(page, "public-match");

  // Also the player's own card, reached the way a stranger would: through search.
  await page.goto("/search");
  await page.getByTestId("search-input").fill("Pardeep");
  const hit = page.getByTestId("search-results").getByText("Pardeep").first();
  await expect(hit).toBeVisible({ timeout: 20_000 });
  await hit.click();
  await page.waitForTimeout(2500);
  const cardBody = (await page.locator("body").textContent()) ?? "";
  for (const number of [MOBILE_A, MOBILE_B]) {
    if (cardBody.includes(number)) leaked.push(`player card shows ${number}`);
  }
  await shot(page, "public-card");

  expect(leaked).toEqual([]);

  await owner.close();
  await stranger.close();
});

/**
 * The same promise, asked of the database rather than of the page. A number that no screen shows is still
 * published if the record behind the screen carries it, and cricket and athletics records did.
 */
test("no player's number is in a cricket or athletics record", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signInForReal(page, SCORER_A);
  await page.goto("/cricket/new");
  await page.getByTestId("team-a").fill("Patna");
  await page.getByTestId("team-b").fill("Ranchi");
  await page.getByTestId("squad-a").fill(`7 Asha ${MOBILE_A}`);
  await page.getByTestId("squad-b").fill(`9 Bina ${MOBILE_B}`);
  await page.getByTestId("create-cricket").click();
  await page.waitForURL(/\/cricket\/.+\/score/, { timeout: 30_000 });
  const match = await waitForRow(page, "cricket", page.url().split("/cricket/")[1].split("/")[0], (d) => !!d.sides);
  expect(JSON.stringify(match)).toContain("cardId");
  for (const number of [MOBILE_A, MOBILE_B]) expect(JSON.stringify(match)).not.toContain(number);

  await page.goto("/athletics/new");
  await page.getByTestId("field-list").fill(`101 Asha ${MOBILE_A}\n102 Bina ${MOBILE_B}`);
  await page.getByTestId("create-athletics").click();
  await page.waitForURL(/\/athletics\/.+\/score/, { timeout: 30_000 });
  const event = await waitForRow(page, "athletics", page.url().split("/athletics/")[1].split("/")[0], (d) => !!d.athletes);
  expect(JSON.stringify(event)).toContain("cardId");
  for (const number of [MOBILE_A, MOBILE_B]) expect(JSON.stringify(event)).not.toContain(number);
});
