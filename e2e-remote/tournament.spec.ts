import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal } from "./helpers";

const shot = shotter("remote-tournament");

/**
 * A kabaddi tournament against the real database.
 *
 * Tournaments touch more documents than anything else: the tournament, its fixtures, the match a
 * fixture creates, and the points table that reads back from the result. Each of those is a
 * separate row, so this is the flow most exposed to a write that quietly fails to land.
 */
test("a kabaddi tournament and its entries survive a reload from the database", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);
  await page.goto("/");

  await page.getByText("+ Tournament").click();
  await page.getByRole("button", { name: /kabaddi/i }).first().click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("Bihar Kabaddi Cup");
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^league$/i }).click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();

  // Kabaddi rules are editable here now, so set a short half and check it reaches the database.
  await page.getByTestId("kabaddi-rules-toggle").click({ force: true });
  await page.getByTestId("rule-halfMinutes").fill("12");
  await page.getByRole("button", { name: /create tournament/i }).click();
  // Not /tournaments/[^/]+$ — that also matches /tournaments/new, which the form is already on, so
  // the wait returns at once and the id read out of the URL is the word "new".
  await page.waitForURL(/\/tournaments\/(?!new$)[^/]+$/, { timeout: 30_000 });
  const id = page.url().match(/tournaments\/([^/?]+)/)![1];
  expect(id).not.toBe("new");
  await expect(page.getByRole("heading", { name: /Bihar Kabaddi Cup/ })).toBeVisible({ timeout: 20_000 });
  await shot(page, "created");

  // It must be in the database, with the edited rule, not just on this screen.
  const fetchRows = async () => {
    const res = await page.request.get(
      `${process.env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/documents?collection=eq.tournaments&id=eq.${id}&select=data`,
      { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, Authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!}` } },
    );
    return (await res.json()) as { data: Record<string, unknown> }[];
  };
  const deadline = Date.now() + 40_000;
  let rows = await fetchRows();
  while (rows.length === 0 && Date.now() < deadline) {
    await page.waitForTimeout(1500);
    rows = await fetchRows();
  }
  expect(rows).toHaveLength(1);
  expect(rows[0].data.name).toBe("Bihar Kabaddi Cup");
  // The rules editor on the last step must actually reach the tournament, not just the summary line.
  expect((rows[0].data.kabaddiRules as { halfMinutes: number }).halfMinutes).toBe(12);

  // A spectator with an empty browser must see the same tournament.
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto(`/tournaments/${id}`);
  await expect(strangerPage.getByRole("heading", { name: /Bihar Kabaddi Cup/ })).toBeVisible({ timeout: 25_000 });
  await shot(strangerPage, "spectator-sees-tournament");

  await ctx.close();
  await stranger.close();
});
