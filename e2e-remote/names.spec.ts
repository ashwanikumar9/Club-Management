import { expect, test, type Page } from "@playwright/test";
import { SCORER_A, SCORER_B, SUPABASE_KEY, SUPABASE_URL, personOf, recognised, rpc, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-names");

/**
 * Names in front, numbers behind, asked of the real database.
 *
 * What a page shows is half of it. Every record can be read by anybody with the key that is in the app's own
 * JavaScript, so these look at what comes back from the server as well.
 */
const WHO = "organiser|user|by|addedBy|createdBy|undoneBy|deletedBy|closedBy|decidedBy|editedBy|activeScorer|from|to|captain";
const A_CONTACT = String.raw`(\+\d{8,15}|[^"@ ]+@[^"@ ]+)`;
const LEAKS = [
  new RegExp(String.raw`"(${WHO})":"${A_CONTACT}"`),
  new RegExp(String.raw`"(scorers|admins)":\[[^\]]*"${A_CONTACT}"`),
  /"summary":"[^"]*(\+\d{8,15}|@[a-z0-9-]+\.[a-z]{2,})/i,
  /"(contact|contactHints|birthYear|inviteCode|scorerCode)":/,
];
const letters = () => Math.random().toString(36).replace(/[^a-z]/g, "").slice(0, 7).padEnd(5, "x");
const anon = { apikey: SUPABASE_KEY };

async function everyRecord(page: Page) {
  const out: { collection: string; id: string; data: object }[] = [];
  for (let from = 0; ; from += 200) {
    const res = await page.request.get(`${SUPABASE_URL}/rest/v1/documents?select=collection,id,data&order=collection,id`, { headers: { ...anon, Range: `${from}-${from + 199}` } });
    const rows = (await res.json()) as typeof out;
    out.push(...rows);
    if (rows.length < 200) return out;
  }
}

/** Says who they are, whether or not they have been asked before: the test accounts outlive each run. */
async function call(page: Page, name: string, username: string) {
  const form = page.getByTestId("profile-form");
  const add = page.getByRole("button", { name: /add your name/i });
  if (await add.count()) await add.click();
  else {
    await page.getByRole("button", { name: /^signed in as/i }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^change$/i }).click();
  }
  await form.getByLabel("Your name").fill(name);
  await form.getByLabel("Username").fill(username);
  await form.getByRole("button", { name: /^save$/i }).click();
}

test("no record anybody can read holds a number, an email or a private detail", async ({ page }) => {
  const records = await everyRecord(page);
  expect(records.length).toBeGreaterThan(900); // the ones made before usernames are all still there
  const leaks = records.filter((r) => LEAKS.some((l) => l.test(JSON.stringify(r.data)))).map((r) => `${r.collection}/${r.id}`);
  expect(leaks).toEqual([]);
});

test("a visitor can turn an id into a name, and into nothing else", async ({ page }) => {
  const a = await personOf(page, SCORER_A);
  await rpc(page, "save_profile", { full_name: "Riya Sharma", wanted: "" }, a.token);
  const asked = await rpc(page, "names_of", { ids: [a.id, "u_nobody000000"] });
  expect(await asked.json()).toEqual([{ person: a.id, full_name: "Riya Sharma", joined: true }]);
  // Only somebody who has an id already. There is no asking for everybody.
  for (const ids of [[], [SCORER_A], [a.username], ["%"]]) expect(await (await rpc(page, "names_of", { ids })).json()).toEqual([]);

  for (const table of ["people", "profiles", "lookups", "old_usernames"]) {
    expect((await page.request.get(`${SUPABASE_URL}/rest/v1/${table}?select=*`, { headers: anon })).ok(), table).toBe(false);
    expect((await page.request.get(`${SUPABASE_URL}/rest/v1/${table}?select=*`, { headers: { ...anon, "Accept-Profile": "private" } })).ok(), table).toBe(false);
  }
  for (const [name, args] of [["ensure_me", {}], ["save_profile", { full_name: "Hacked", wanted: "" }], ["find_person", { key: SCORER_A }], ["find_player", { contact_key: SCORER_A }]] as const) {
    expect((await rpc(page, name, args)).ok(), name).toBe(false);
  }
  for (const table of ["player_contacts", "player_details", "registrations", "scorer_links"]) {
    const res = await page.request.get(`${SUPABASE_URL}/rest/v1/${table}?select=*`, { headers: anon });
    expect(res.ok() ? await res.json() : [], table).toEqual([]);
  }
});

test("a scorer is found by username, and everybody sees their name", async ({ browser }) => {
  const [one, two] = [`riya_${letters()}`, `arjun_${letters()}`];
  const a = await (await browser.newContext()).newPage();
  const b = await (await browser.newContext()).newPage();
  await signInForReal(a, SCORER_A);
  await signInForReal(b, SCORER_B);
  await a.goto("/");
  await b.goto("/");
  await recognised(a);
  await recognised(b);

  await call(a, "Riya Sharma", one);
  await expect(a.getByRole("button", { name: "Signed in as Riya Sharma" })).toBeVisible();
  await shot(a, "named");
  await call(b, "Arjun Mehta", one);
  await expect(b.getByText(`@${one} is taken. Try another.`)).toBeVisible();
  await b.getByTestId("profile-form").getByLabel("Username").fill(two);
  await b.getByTestId("profile-form").getByRole("button", { name: /^save$/i }).click();
  await expect(b.getByRole("button", { name: "Signed in as Arjun Mehta" })).toBeVisible();

  // One adds the other by username, and then is told they are in already when adding them by email.
  await a.goto("/football/new");
  await a.getByPlaceholder("Home team").fill("Mohun");
  await a.getByPlaceholder("Away team").fill("Salgaocar");
  await a.getByTestId("create-football").click();
  await a.waitForURL(/\/football\/.+\/score/, { timeout: 30_000 });
  const id = a.url().split("/football/")[1].split("/")[0];
  await a.getByTestId("who-can-score").locator("summary").click();
  const panel = a.getByTestId("scorers-panel");
  const add = async (who: string) => {
    await panel.getByPlaceholder(/username/i).fill(who);
    await panel.getByRole("button", { name: /^add$/i }).click();
  };
  await add(`@nobody_${letters()}`);
  await expect(panel).toContainText(/Nobody has the username/);
  await add(`@${two}`);
  await expect(panel.getByRole("button", { name: "Remove Arjun Mehta" })).toBeVisible();
  await add(SCORER_B);
  await expect(panel).toContainText("Arjun Mehta already has scoring access.");
  await shot(a, "added");

  const row = await waitForRow(a, "football", id, (d) => (d.scorers as unknown[]).length === 1);
  expect(JSON.stringify(row)).not.toMatch(/@|Arjun|Riya/);

  // The other person is let in, and their phone knows who added them.
  await b.goto(`/football/${id}/score`);
  await expect(b.getByTestId("toss-A")).toBeVisible({ timeout: 20_000 });
  await b.getByTestId("who-can-score").locator("summary").click();
  await expect(b.getByTestId("scorers-panel")).toContainText("Added by Riya Sharma");
  const stranger = await (await browser.newContext()).newPage();
  await stranger.goto(`/football/${id}`);
  await stranger.waitForTimeout(3000);
  expect(await stranger.locator("body").innerText()).not.toMatch(new RegExp(`rallyscorer\\.app|\\bu_[a-z0-9]{12}|${one}|${two}`));
});

test("an old copy of the app cannot publish an address again", async ({ page }) => {
  const a = await personOf(page, SCORER_A);
  const save = (data: object) =>
    page.request.post(`${SUPABASE_URL}/rest/v1/documents`, { headers: { ...anon, Authorization: `Bearer ${a.token}` }, data: { collection: "matches", id: `old-${letters()}`, version: 0, data } });
  const refused = await save({ organiser: a.id, status: "scheduled", scorers: [SCORER_B] });
  expect(refused.ok()).toBe(false);
  expect(await refused.text()).toContain("Reload the page");
  expect((await save({ organiser: SCORER_A, status: "scheduled", scorers: [] })).ok()).toBe(false);
});

test("points scored offline before the update still arrive, without the address", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  await signInForReal(page, SCORER_A);
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna");
  await page.getByPlaceholder(/Other team/).fill("Bengal");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click();
  await page.getByTestId("start-kabaddi").click();
  await waitForRow(page, "kabaddi", id, (d) => d.status === "live");
  await page.getByTestId("touches-1").click();
  await page.getByTestId("raider-safe").click();
  await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);

  // The phone as the old version left it: one raid ahead of the database, with the address in every field.
  const a = await personOf(page, SCORER_A);
  await page.evaluate(
    ([mid, person, address]) => {
      const key = "cm.kabaddi.v1";
      const all = JSON.parse(localStorage.getItem(key)!);
      const m = all[mid];
      const old = JSON.parse(JSON.stringify(m).replaceAll(person, address));
      old.events.push({ ...old.events[0], id: "offline-raid" });
      old.version = m.version + 1;
      old.scorerCode = "abcdefghijkl";
      localStorage.setItem(key, JSON.stringify({ ...all, [mid]: old }));
    },
    [id, a.id, SCORER_A] as const,
  );
  await page.reload();
  const row = await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 2, 40_000);
  expect(JSON.stringify(row)).not.toMatch(/@|scorerCode/);
  expect(row.organiser).toBe(a.id);
});

test("a team is joined by its link, and the code is not in the team", async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await signInForReal(a, SCORER_A);
  await a.goto("/teams/new");
  const name = `Smashers ${letters()}`;
  await a.getByPlaceholder(/smashers/i).first().fill(name);
  await a.getByRole("button", { name: /badminton/i }).first().click();
  await a.getByRole("button", { name: /create/i }).last().click();
  await a.waitForURL(/\/teams\/(?!new)/, { timeout: 30_000 });
  const id = a.url().split("/teams/")[1];
  const link = (await a.getByText(/\/teams\/.+\/join\/[a-z0-9]{12,}/).textContent())!.trim();
  const code = link.split("/join/")[1];
  expect(JSON.stringify(await waitForRow(a, "teams", id, () => true))).not.toContain(code);

  const b = await (await browser.newContext()).newPage();
  await signInForReal(b, SCORER_B);
  await b.goto(`/teams/${id}/join/wrongcode1234`);
  await b.getByLabel("Your name").fill("Arjun");
  await b.getByRole("button", { name: /^join /i }).click();
  await expect(b.getByText(/no longer valid/)).toBeVisible({ timeout: 20_000 });
  await b.goto(`/teams/${id}/join/${code}`);
  await b.getByLabel("Your name").fill("Arjun");
  await b.getByRole("button", { name: /^join /i }).click();
  await b.waitForURL(new RegExp(`/teams/${id}$`), { timeout: 20_000 });
  const team = await waitForRow(b, "teams", id, (d) => (d.players as unknown[]).length === 1);
  expect(JSON.stringify(team)).not.toMatch(/@/);
  // Joining as a player does not make somebody an admin of the team.
  expect(team.scorers).toEqual([]);
  const sneak = await rpc(b, "join_scoring", { col: "teams", doc_id: id, invite_code: code }, (await personOf(b, SCORER_B)).token);
  expect(sneak.ok()).toBe(false);
});

test("a year of birth is for the player and whoever made the card", async ({ browser }) => {
  const page = await (await browser.newContext()).newPage();
  const a = await personOf(page, SCORER_A);
  const b = await personOf(page, SCORER_B);
  const as = (token: string) => ({ ...anon, Authorization: `Bearer ${token}` });
  const id = `card-${letters()}`;
  const made = await page.request.post(`${SUPABASE_URL}/rest/v1/documents`, { headers: as(a.token), data: { collection: "players", id, version: 0, data: { id, version: 0, name: "Asha", organiser: a.id, sports: [], createdAt: new Date().toISOString() } } });
  expect(made.ok(), await made.text()).toBe(true);
  expect((await page.request.post(`${SUPABASE_URL}/rest/v1/player_details`, { headers: as(a.token), data: { player_id: id, birth_year: 2011 } })).ok()).toBe(true);
  expect((await page.request.post(`${SUPABASE_URL}/rest/v1/player_details`, { headers: as(b.token), data: { player_id: id, birth_year: 1999 } })).ok()).toBe(false);
  const seenBy = async (headers: Record<string, string>) => {
    const res = await page.request.get(`${SUPABASE_URL}/rest/v1/player_details?player_id=eq.${id}&select=birth_year`, { headers });
    return res.ok() ? await res.json() : [];
  };
  expect(await seenBy(as(a.token))).toEqual([{ birth_year: 2011 }]);
  expect(await seenBy(as(b.token))).toEqual([]);
  expect(await seenBy(anon)).toEqual([]);
});
