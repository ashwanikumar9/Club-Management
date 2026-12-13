import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-cold-open");

/**
 * Opening a shared link in a browser that has never seen this app.
 *
 * This is how nearly everyone arrives: a link in a group chat. Until the database answers, the app
 * knows nothing — and an empty collection reads exactly like a loaded one, so pages concluded the
 * record was missing and said "this does not exist". Anyone who believed that would close the tab.
 * These tests watch the page from the first moment and fail if that sentence ever appears.
 */
test("a shared kabaddi link never claims the match does not exist", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Cold Open XI");
  await page.getByPlaceholder(/Other team/).fill("Fresh Browser FC");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  await waitForRow(page, "kabaddi", id, (d) => d.status === "live");
  await ctx.close();

  // A completely fresh browser, as a spectator would have.
  const freshCtx = await browser.newContext();
  const fresh = await freshCtx.newPage();
  const seen: string[] = [];
  await fresh.goto(`/kabaddi/${id}`);
  for (let i = 0; i < 24; i += 1) {
    const body = (await fresh.locator("body").textContent()) ?? "";
    if (/does not exist/i.test(body)) seen.push(`t=${i * 250}ms`);
    if (/Cold Open XI/.test(body)) break;
    await fresh.waitForTimeout(250);
  }
  await expect(fresh.getByText(/Cold Open XI/).first()).toBeVisible({ timeout: 20_000 });
  await shot(fresh, "kabaddi-cold-open");
  expect(seen).toEqual([]);
  await freshCtx.close();
});

test("a shared meet link never claims the meet does not exist", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);

  await page.goto("/meets/new");
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("Cold Open Meet");
  await page.getByPlaceholder(/Main Ground/).fill("Ground");
  await page.getByPlaceholder(/e\.g\. Patna/).fill("Patna");
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: /^Team$/ }).first().click({ force: true });
  await page.getByRole("button", { name: /^Next/ }).click();
  await page.getByRole("button", { name: /^Next/ }).click();
  const openBox = page.locator('input[type="checkbox"]').first();
  if (!(await openBox.isChecked())) await openBox.check();
  await page.getByRole("button", { name: /create sports meet/i }).click();
  await page.waitForURL(/\/meets\/(?!new$)[^/]+$/, { timeout: 30_000 });
  const meetId = page.url().match(/meets\/([^/?]+)/)![1];
  await waitForRow(page, "meets", meetId, (d) => (d.events as unknown[]).length === 1);
  await ctx.close();

  // Both the meet page and the registration page, from a fresh browser.
  for (const path of [`/meets/${meetId}`, `/meets/${meetId}/register`]) {
    const freshCtx = await browser.newContext();
    const fresh = await freshCtx.newPage();
    await signInForReal(fresh, SCORER_A);
    const seen: string[] = [];
    await fresh.goto(path);
    for (let i = 0; i < 24; i += 1) {
      const body = (await fresh.locator("body").textContent()) ?? "";
      if (/does not exist/i.test(body)) seen.push(`${path} at t=${i * 250}ms`);
      if (/Cold Open Meet/.test(body)) break;
      await fresh.waitForTimeout(250);
    }
    await expect(fresh.getByText(/Cold Open Meet/).first()).toBeVisible({ timeout: 20_000 });
    expect(seen).toEqual([]);
    await freshCtx.close();
  }
});
