import { expect, test, type Page } from "@playwright/test";
import { createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";
import type { KabaddiMatch } from "@/lib/kabaddi/types";
import { SCORER_A, SUPABASE_KEY, SUPABASE_URL, personOf, readRow, recognised, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-autoclose");
const HOUR = 3_600_000;

/** A match in its second half, with the last raid `ago` milliseconds ago. */
function playedOut(organiser: string, ago: number): KabaddiMatch {
  let m = createKabaddiMatch({ title: "", venue: "", livestreamUrl: "", rules: KABADDI_RULES, organiser, sides: { A: { name: "Walked Off", players: [] }, B: { name: "Left Open", players: [] } } });
  m = startKabaddiMatch(setFirstRaider(m, organiser, "A"), organiser);
  m = recordRaid(m, organiser, { side: "A", touches: 2, bonus: false, raiderOut: false } as never).match;
  const back = (text: string) => text.replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z/g, (t) => new Date(Date.parse(t) - ago).toISOString());
  const old = JSON.parse(back(JSON.stringify({ ...m, half: 2, version: 5 }))) as KabaddiMatch;
  // The clock of the second half, run down and stopped.
  const at = new Date(Date.now() - ago).toISOString();
  return { ...old, clock: [{ id: "c1", half: 2, action: "start", at, by: organiser }, { id: "c2", half: 2, action: "pause", at, by: organiser }] };
}

/** Puts a record straight into the database, last changed when we say it was. */
async function insert(page: Page, token: string, doc: KabaddiMatch, changed: number) {
  const res = await page.request.post(`${SUPABASE_URL}/rest/v1/documents`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    data: { collection: "kabaddi", id: doc.id, version: doc.version, data: doc, updated_at: new Date(Date.now() - changed).toISOString() },
  });
  expect(res.ok(), await res.text()).toBe(true);
}
const closeIt = (page: Page, token: string, doc: KabaddiMatch) =>
  page.request.patch(`${SUPABASE_URL}/rest/v1/documents?collection=eq.kabaddi&id=eq.${doc.id}&version=eq.${doc.version}`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: "return=representation" },
    data: { version: doc.version + 1, data: { ...doc, version: doc.version + 1, status: "closed", autoClosed: true } },
  });

test("a match left open is closed for a visitor at once, and in the database when the organiser next opens the app", async ({ browser }) => {
  const visitor = await (await browser.newContext()).newPage();
  const a = await personOf(visitor, SCORER_A);
  const doc = playedOut(a.id, 2 * HOUR);
  await insert(visitor, a.token, doc, 2 * HOUR);

  await visitor.goto(`/kabaddi/${doc.id}`);
  await expect(visitor.getByTestId("kabaddi-status")).toContainText("Final", { timeout: 20_000 });
  await expect(visitor.getByTestId("closed-itself")).toBeVisible();
  await expect(visitor.getByTestId("kabaddi-result")).toContainText("Walked Off");
  await shot(visitor, "visitor");
  expect((await readRow(visitor, "kabaddi", doc.id))?.data).toMatchObject({ status: "live" });

  const organiser = await (await browser.newContext()).newPage();
  await signInForReal(organiser, SCORER_A);
  await organiser.goto(`/kabaddi/${doc.id}`);
  const row = await waitForRow(organiser, "kabaddi", doc.id, (d) => d.status === "closed", 90_000);
  expect(row).toMatchObject({ autoClosed: true, version: 6 });
  expect(row.events).toEqual(doc.events);
});

test("a phone with the wrong time cannot close a match that is being played", async ({ page }) => {
  const a = await personOf(page, SCORER_A);
  const doc = playedOut(a.id, 2 * HOUR); // the scorer's own phone is two hours slow
  await insert(page, a.token, doc, 60_000); // but the database saw it a minute ago
  const refused = await closeIt(page, a.token, doc);
  expect(refused.ok()).toBe(false);
  expect(await refused.text()).toContain("less than an hour ago");

  // And an app that goes by the database's time does not show it as closed either.
  await page.goto(`/kabaddi/${doc.id}`);
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live", { timeout: 20_000 });
});

test("raids scored out of signal are kept when the match closed by itself meanwhile", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);
  const a = await personOf(page, SCORER_A);
  const doc = playedOut(a.id, 60_000);
  await insert(page, a.token, doc, 2 * HOUR);
  await page.goto(`/kabaddi/${doc.id}/score`);
  await recognised(page);
  await expect(page.getByTestId("touches-1")).toBeVisible({ timeout: 20_000 });

  await ctx.setOffline(true);
  for (let i = 0; i < 2; i++) {
    await page.getByTestId("touches-1").click();
    await page.getByTestId("raider-safe").click();
  }
  // Somebody else's phone, seeing nothing for an hour, writes down that it closed.
  const other = await (await browser.newContext()).newPage();
  expect((await closeIt(other, a.token, doc)).ok()).toBe(true);
  expect((await readRow(other, "kabaddi", doc.id))?.data).toMatchObject({ status: "closed" });

  await ctx.setOffline(false);
  const row = await waitForRow(other, "kabaddi", doc.id, (d) => (d.events as unknown[]).length === 3, 90_000);
  expect(row.status).toBe("live");
  expect(row.autoClosed).toBeUndefined();
  await expect(page.getByTestId("kabaddi-status")).toContainText("Live");
});
