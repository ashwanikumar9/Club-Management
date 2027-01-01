import { expect, test } from "@playwright/test";
import { confirmTap, SCORER_A, SUPABASE_KEY, SUPABASE_URL, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-khokho");

/**
 * The whole kho-kho journey against the real database.
 *
 * The prototype suite already covers the rules of the game. What only a real backend can show is
 * whether each step actually reaches Postgres and survives coming back — and for a brand new
 * collection there is one failure mode that prototype mode cannot see at all: the `documents` table
 * carries a CHECK constraint enumerating collection names, so until a migration adds 'khokho' every
 * write is refused by Postgres while the screen keeps showing a perfect scoreboard. That is exactly
 * what this file is for.
 */

/** A name nothing else will share, so the match can be found again without relying on an empty database. */
const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;

test("create, score, close and re-read a kho-kho match", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  const teamA = unique("Maharashtra");
  await page.goto("/khokho/new");
  await page.getByTestId("team-a").fill(teamA);
  await page.getByTestId("team-b").fill("Railways");
  await page.getByTestId("squad-a").fill("7 Ramji 9000000071\n9 Suyash 9000000072");
  await page.getByTestId("squad-b").fill("3 Nasir 9000000073");

  // A 4-minute turn, to prove an edited rule is stored and not merely held in the form.
  await page.getByTestId("khokho-rules-toggle").click({ force: true });
  await page.getByTestId("rule-turnMinutes").fill("4");
  await page.getByTestId("create-khokho").click();
  await page.waitForURL(/\/khokho\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/khokho/")[1].split("/")[0];

  // The document must exist in Postgres before anything else is believed. If the collection were
  // still refused by the check constraint, this is where it would show.
  const created = await waitForRow(page, "khokho", id, (d) => d.sport === "kho_kho");
  expect((created.rules as { turnMinutes: number }).turnMinutes).toBe(4);

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-khokho").click({ force: true });
  await expect(page.getByTestId("khokho-clock")).toHaveAttribute("data-running", "yes");

  const out = async (chaser: string, kind = "touch") => {
    await page.getByTestId("chaser-picker").getByRole("button", { name: new RegExp(chaser) }).click({ force: true });
    await page.getByTestId(`out-${kind}`).click({ force: true });
    await page.waitForTimeout(250);
  };

  // Six outs in turn 1, one of them a pole dive, so the stored log has to carry the manner of each.
  for (let i = 0; i < 5; i += 1) await out("Ramji");
  await out("Ramji", "pole_dive");
  await expect(page.getByTestId("score-A")).toHaveText("6");
  await shot(page, "turn-one");

  // The screen says six. The database must agree, or every other device is looking at a different
  // match — the failure that browser storage can never reveal, because there writing and reading
  // are the same thing.
  const scored = await waitForRow(page, "khokho", id, (d) => (d.events as unknown[]).length === 6);
  const events = scored.events as { kind: string; how?: string; turn: number }[];
  expect(events.filter((e) => e.how === "pole_dive")).toHaveLength(1);
  expect(events.every((e) => e.turn === 1)).toBe(true);

  // End the turn: the sides swap, and the turn number has to be stored, not just rendered.
  await confirmTap(page, "end-turn");
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 2 of 4");
  await expect(page.getByTestId("role-B")).toContainText("Chasing");
  await waitForRow(page, "khokho", id, (d) => d.turn === 2);

  // A new turn starts paused on purpose: the sides change ends and the scorer starts it on the
  // whistle. So the clock has to be started again before it can be paused.
  await expect(page.getByTestId("khokho-clock")).toHaveAttribute("data-running", "no");
  await page.getByTestId("khokho-clock").click({ force: true });
  await expect(page.getByTestId("khokho-clock")).toHaveAttribute("data-running", "yes");

  await page.getByTestId("out-touch").click({ force: true });
  await expect(page.getByTestId("score-B")).toHaveText("1");

  // Pause the clock, then leave the page entirely and come back: score, turn and clock must all
  // come back from the database rather than from a local copy that happens to still be there.
  await page.getByTestId("khokho-clock").click({ force: true });
  const paused = await page.getByTestId("khokho-clock").textContent();

  // Wait for the pause to be in the stored row before navigating. This is the assertion, not a
  // workaround for one: a pause that never reaches Postgres means every other device keeps counting,
  // and under league rules keeps earning the defending side Dream Run time that was never played.
  await waitForRow(page, "khokho", id, (d) => {
    const clock = (d.clock ?? []) as { turn: number; action: string }[];
    return clock.some((c) => c.turn === 2 && c.action === "pause");
  });

  await page.goto("/");
  await page.goto(`/khokho/${id}/score`);
  await expect(page.getByTestId("score-A")).toHaveText("6");
  await expect(page.getByTestId("score-B")).toHaveText("1");
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 2 of 4");
  await expect(page.getByTestId("khokho-clock")).toHaveText(paused!);
  await expect(page.getByTestId("khokho-clock")).toHaveAttribute("data-running", "no");
  await shot(page, "after-reload");

  await confirmTap(page, "close-khokho");
  await expect(page.getByTestId("khokho-status")).toHaveText(/final/i);
  const closed = await waitForRow(page, "khokho", id, (d) => d.status === "closed");
  expect((closed.events as unknown[]).length).toBe(7);

  // Findable by side A's name, i.e. genuinely queryable in Postgres and not just addressable by id.
  const res = await page.request.get(
    `${SUPABASE_URL}/rest/v1/documents?collection=eq.khokho&data->sides->A->>name=eq.${encodeURIComponent(teamA)}&select=id`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
  );
  expect(await res.json()).toEqual([{ id }]);
  await shot(page, "closed");
});

test("a spectator with no account sees the finished match", async ({ page, browser }) => {
  await signInForReal(page, SCORER_A);

  const teamA = unique("Bihar");
  await page.goto("/khokho/new");
  await page.getByTestId("team-a").fill(teamA);
  await page.getByTestId("team-b").fill("Jharkhand");
  await page.getByTestId("create-khokho").click();
  await page.waitForURL(/\/khokho\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/khokho/")[1].split("/")[0];

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-khokho").click({ force: true });
  await page.getByTestId("out-sky_dive").click({ force: true });
  await confirmTap(page, "close-khokho");
  await waitForRow(page, "khokho", id, (d) => d.status === "closed");

  // A clean browser: no session, no local copy, nothing but the link. This is what being sent a
  // result actually looks like, and it only works if the row is readable by an anonymous reader.
  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  // The base URL rather than a hardcoded localhost: a new context does not inherit baseURL, and
  // hardcoding it meant this test quietly checked whatever was running locally even when the run
  // was pointed at a deployment.
  const base = test.info().project.use.baseURL ?? "http://localhost:3125";
  await guestPage.goto(`${base}/khokho/${id}`);
  await expect(guestPage.getByTestId("score-A")).toHaveText("1");
  await expect(guestPage.getByTestId("khokho-status")).toHaveText(/final/i);
  await guestPage.getByTestId("tab-commentary").click();
  await expect(guestPage.getByTestId("khokho-feed")).toContainText(/SKY DIVE/i);
  // And no scoring controls, because a spectator is not a scorer.
  await expect(guestPage.getByTestId("out-touch")).toHaveCount(0);
  await guest.close();
});

test("a stranger cannot score or delete somebody else's kho-kho match", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  const teamA = unique("Gujarat");
  await page.goto("/khokho/new");
  await page.getByTestId("team-a").fill(teamA);
  await page.getByTestId("team-b").fill("Odisha");
  await page.getByTestId("create-khokho").click();
  await page.waitForURL(/\/khokho\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/khokho/")[1].split("/")[0];
  const before = await waitForRow(page, "khokho", id, (d) => d.sport === "kho_kho");

  // Straight at the database with the anonymous key, bypassing the UI entirely: row-level security
  // is the only thing standing between a shared link and anyone editing the match behind it.
  const headers = { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, "Content-Type": "application/json" };
  const patch = await page.request.patch(
    `${SUPABASE_URL}/rest/v1/documents?collection=eq.khokho&id=eq.${id}`,
    { headers, data: { data: { ...before, title: "hijacked" } } },
  );
  const del = await page.request.delete(`${SUPABASE_URL}/rest/v1/documents?collection=eq.khokho&id=eq.${id}`, {
    headers,
  });

  // A refusal and an accepted-but-changed-nothing are both safe, and which one Postgres gives back
  // depends on how the policy is written, so the row itself is the assertion rather than the status
  // code. The statuses go in the message so a failure says what the server actually did.
  const after = await readRowOrFail(page, id);
  expect(
    after.title,
    `anonymous PATCH returned ${patch.status()} and DELETE returned ${del.status()}`,
  ).toBe(before.title);
  expect(after.title).not.toBe("hijacked");

  // The organiser can still score it, so the policy refused the stranger rather than locking the row.
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-khokho").click({ force: true });
  await page.getByTestId("out-touch").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await waitForRow(page, "khokho", id, (d) => (d.events as unknown[]).length === 1);
});

async function readRowOrFail(page: import("@playwright/test").Page, id: string) {
  const res = await page.request.get(
    `${SUPABASE_URL}/rest/v1/documents?collection=eq.khokho&id=eq.${id}&select=data`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
  );
  const rows = (await res.json()) as { data: Record<string, unknown> }[];
  if (!rows[0]) throw new Error(`kho-kho match ${id} was deleted by an anonymous caller`);
  return rows[0].data;
}
