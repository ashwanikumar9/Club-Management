import { expect, test, type Page } from "@playwright/test";
import { FOOTBALL_RULES } from "../src/lib/football/rules";
import { SPORTS } from "../src/lib/rally/sports";
import { addEntry, createTournament, generateFixtures } from "../src/lib/tournament/mutations";
import { createMatch } from "../e2e/helpers";
import { SCORER_A, SCORER_B, SUPABASE_KEY, SUPABASE_URL, confirmTap, readRow, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-volunteers");

/**
 * The people who do most of the scoring at an event, and own none of it.
 *
 * Every other remote test signs in as the organiser. A volunteer is given one match, on their own phone,
 * and may write to nothing else; what they cannot do is enforced by the database, so nothing in the
 * prototype can show where the app quietly relies on it.
 */
async function tokenFor(page: Page, email: string) {
  const res = await page.request.post(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    headers: { apikey: SUPABASE_KEY, "Content-Type": "application/json" },
    data: { email, password: process.env.TEST_USER_PASSWORD! },
  });
  return (await res.json()).access_token as string;
}

async function insert(page: Page, token: string, collection: string, docs: { id: string; version: number }[]) {
  const res = await page.request.post(`${SUPABASE_URL}/rest/v1/documents`, {
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    data: docs.map((d) => ({ collection, id: d.id, data: d, version: d.version })),
  });
  expect(res.ok(), await res.text()).toBe(true);
}

async function winOneNil(page: Page, id: string) {
  await page.goto(`/football/${id}/score`);
  await page.getByTestId("toss-A").click();
  await page.getByTestId("start-football").click();
  if (await page.getByText(/Tap again/).count()) await page.getByTestId("start-football").click();
  await page.getByTestId("scorer-picker").getByRole("button").first().click();
  await page.getByTestId("record-goal").click();
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await confirmTap(page, "close-football");
  await expect(page.getByTestId("football-status")).toContainText("Final");
}

test("a volunteer who joins through the scoring link can score", async ({ browser }) => {
  const organiser = await (await browser.newContext()).newPage();
  await signInForReal(organiser, SCORER_A);
  await organiser.goto("/");
  const id = await createMatch(organiser, "Asha", "Bina");
  const link = (await organiser.getByTestId("scorer-link").textContent())!.trim();

  const volunteer = await (await browser.newContext()).newPage();
  await signInForReal(volunteer, SCORER_B);
  await volunteer.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await volunteer.getByTestId("join-scoring").click();
  await volunteer.waitForURL(/\/score/, { timeout: 20_000 });
  await shot(volunteer, "joined");
  const saved = await waitForRow(volunteer, "matches", id, (d) => JSON.stringify(d.scorers).includes(SCORER_B), 15_000);
  expect(JSON.stringify(saved.scorers)).toContain(SCORER_B);
});

test("volunteers finish both semi-finals, and the final appears", async ({ browser }) => {
  const organiser = await (await browser.newContext()).newPage();
  const token = await tokenFor(organiser, SCORER_A);
  let t = createTournament({
    name: `Volunteer Cup ${Date.now().toString(36)}`,
    sport: "football",
    format: "team",
    venue: "Ground",
    startDate: "",
    organiser: SCORER_A,
    rules: SPORTS.badminton.rules,
    footballRules: FOOTBALL_RULES,
    points: { win: 3, loss: 0 },
    structure: "knockout",
  });
  for (const n of ["Patna", "Ranchi", "Kolkata", "Cuttack"]) t = addEntry(t, SCORER_A, n, [1, 2, 3].map((i) => ({ name: `${n}${i}`, jersey: String(i) })) as never);
  const made = generateFixtures(t, SCORER_A, { matches: {}, ties: {}, football: {} });
  // Each semi-final has a volunteer on it. The tournament itself does not.
  const semis = made.football!.map((m) => ({ ...m, scorers: [{ user: SCORER_B, addedBy: SCORER_A, addedAt: new Date().toISOString() }] }));
  await insert(organiser, token, "tournaments", [made.tournament]);
  await insert(organiser, token, "football", semis);

  // The organiser's phone is on the home page, in a pocket.
  await signInForReal(organiser, SCORER_A);
  await organiser.goto("/");
  await organiser.waitForTimeout(4000);

  const volunteer = await (await browser.newContext()).newPage();
  await signInForReal(volunteer, SCORER_B);
  for (const m of semis) {
    await winOneNil(volunteer, m.id);
    await waitForRow(volunteer, "football", m.id, (d) => d.status === "closed");
    await volunteer.waitForTimeout(1500);
    // Their result was saved, so nothing should say otherwise.
    await expect(volunteer.getByText(/wasn.t saved|permission/i)).toHaveCount(0);
  }
  await shot(volunteer, "semi-finished");

  const row = await waitForRow(
    organiser,
    "tournaments",
    made.tournament.id,
    (d) => (d.fixtures as { footballId?: string }[]).filter((f) => f.footballId).length === 3,
    20_000,
  );
  const final = (row.fixtures as { footballId?: string }[]).map((f) => f.footballId!).find((id) => !semis.some((m) => m.id === id))!;
  await organiser.waitForTimeout(1500);
  expect((await readRow(organiser, "football", final))?.data.entryIds).toBeTruthy();
  await organiser.goto(`/tournaments/${made.tournament.id}`);
  await shot(organiser, "the-final");
});

test("a raid whose reply is lost on the way back counts once", async ({ browser }) => {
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
  await page.waitForTimeout(1500);

  // The save reaches the database. The signal goes before the answer comes back.
  let lost = 0;
  await page.route("**/rest/v1/documents**", async (route) => {
    if (route.request().method() === "PATCH" && lost === 0) {
      lost += 1;
      await route.fetch();
      await route.abort("connectionreset");
      return;
    }
    await route.continue();
  });
  await page.getByTestId("touches-2").click();
  await page.getByTestId("raider-safe").click();
  await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length >= 1);
  await page.waitForTimeout(6000);
  expect(lost).toBe(1);
  const row = await readRow(page, "kabaddi", id);
  expect((row!.data.events as unknown[]).length).toBe(1);
  await expect(page.getByTestId("score-A")).toHaveText("2");
  await shot(page, "counted-once");
});

test("a volunteer takes a kabaddi match over from the organiser's dead phone", async ({ browser }) => {
  const organiser = await (await browser.newContext()).newPage();
  await signInForReal(organiser, SCORER_A);
  await organiser.goto("/kabaddi/new");
  await organiser.getByPlaceholder(/Raiding team/).fill("Patna");
  await organiser.getByPlaceholder(/Other team/).fill("Bengal");
  await organiser.getByTestId("create-kabaddi").click();
  await organiser.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = organiser.url().split("/kabaddi/")[1].split("/")[0];
  await organiser.getByTestId("toss-A").click();
  await organiser.getByTestId("start-kabaddi").click();
  await organiser.getByTestId("touches-1").click();
  await organiser.getByTestId("raider-safe").click();
  await waitForRow(organiser, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);
  await organiser.getByTestId("who-can-score").locator("summary").click();
  await expect(organiser.getByTestId("scorer-link")).toBeVisible();
  const link = (await organiser.getByTestId("scorer-link").textContent())!.trim();
  // The secret is in the link, and not in anything a stranger can read.
  const code = link.split("/").pop()!;
  expect(JSON.stringify(await readRow(organiser, "kabaddi", id))).not.toContain(code);
  const peek = await organiser.request.get(`${SUPABASE_URL}/rest/v1/scorer_links?select=code`, { headers: { apikey: SUPABASE_KEY } });
  expect(await peek.text()).not.toContain(code);
  await organiser.close();

  const volunteer = await (await browser.newContext()).newPage();
  await signInForReal(volunteer, SCORER_B);
  await volunteer.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await volunteer.getByTestId("join-scoring").click();
  await volunteer.waitForURL(/\/score/, { timeout: 20_000 });
  await volunteer.getByRole("button", { name: /request to take over/i }).click();
  await shot(volunteer, "asking");
  await expect(volunteer.getByTestId("raider-safe")).toBeVisible({ timeout: 25_000 });
  await volunteer.getByTestId("touches-1").click();
  await volunteer.getByTestId("raider-safe").click();
  const row = await waitForRow(volunteer, "kabaddi", id, (d) => (d.events as unknown[]).length === 2);
  expect(row.activeScorer).toBe(SCORER_B);
  await shot(volunteer, "scoring");
});

test("a raid that fails to send on a weak signal is sent again by itself", async ({ browser }) => {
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
  await page.waitForTimeout(1500);

  // The phone believes it is online. Two requests go nowhere, as they do at the far end of a ground.
  let failed = 0;
  await page.route("**/rest/v1/documents**", async (route) => {
    if (route.request().method() === "PATCH" && failed < 2) {
      failed += 1;
      await route.abort("connectionfailed");
      return;
    }
    await route.continue();
  });
  await page.getByTestId("touches-2").click();
  await page.getByTestId("raider-safe").click();
  await page.waitForTimeout(1200);
  await shot(page, "weak-signal");
  await expect(page.getByText(/\[object Object\]/)).toHaveCount(0);
  const row = await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 1, 20_000);
  expect((row.events as unknown[]).length).toBe(1);
  expect(failed).toBe(2);
});
