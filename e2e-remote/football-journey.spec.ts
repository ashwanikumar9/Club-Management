import { expect, test } from "@playwright/test";
import { confirmTap, SCORER_A, SUPABASE_KEY, SUPABASE_URL, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-football");

/**
 * The football journey against the real database.
 *
 * For a brand new collection the first thing to prove is simply that Postgres accepts it at all: the
 * `documents` table carries a CHECK constraint enumerating collection names, and until a migration
 * adds 'football' every write is refused while the screen keeps showing a perfect scoreboard. That
 * is exactly how kho-kho shipped broken, so it is the first assertion here.
 */
const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;

test("create, score, settle on penalties and re-read a football match", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  const teamA = unique("Bihar FC");
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill(teamA);
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("squad-a").fill("1 Gurpreet 9000000061\n9 Sunil 9000000062");
  await page.getByTestId("squad-b").fill("1 Amrinder 9000000063\n11 Chhetri 9000000064");

  // An edited rule, to prove it is stored and not just held in the form.
  await page.getByTestId("football-rules-toggle").click({ force: true });
  await page.getByTestId("rule-halfMinutes").fill("30");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/football/")[1].split("/")[0];

  const created = await waitForRow(page, "football", id, (d) => d.sport === "football");
  expect((created.rules as { halfMinutes: number }).halfMinutes).toBe(30);

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-football").click({ force: true });
  await expect(page.getByTestId("football-clock")).toHaveAttribute("data-running", "yes");

  // A goal each, with a named scorer, so the stored log has to carry the players too.
  await page.getByTestId("panel-goal").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await page.getByTestId("scorer-picker").getByRole("button", { name: /Sunil/ }).click({ force: true });
  await page.getByTestId("record-goal").click({ force: true });
  await page.getByTestId("side-B").click({ force: true });
  await page.getByTestId("scorer-picker").getByRole("button", { name: /Chhetri/ }).click({ force: true });
  await page.getByTestId("record-goal").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await expect(page.getByTestId("score-B")).toHaveText("1");

  const scored = await waitForRow(page, "football", id, (d) => (d.events as unknown[]).length === 2);
  expect((scored.events as { kind: string; scorerId?: string }[]).every((e) => !!e.scorerId)).toBe(true);
  await shot(page, "level");

  // A booking, which has to survive too.
  await page.getByTestId("panel-card").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await page.getByTestId("card-picker").getByRole("button", { name: /Gurpreet/ }).click({ force: true });
  await page.getByTestId("card-yellow").click({ force: true });
  await waitForRow(page, "football", id, (d) => (d.events as { kind: string }[]).some((e) => e.kind === "card"));

  await page.getByTestId("panel-goal").click({ force: true });
  await confirmTap(page, "end-period");
  await expect(page.getByTestId("football-period")).toHaveText("Second half");
  await waitForRow(page, "football", id, (d) => d.period === 2);

  // Straight to penalties, and settle it.
  await confirmTap(page, "go-to-penalties");
  await expect(page.getByTestId("shootout-panel")).toBeVisible();
  for (const [side, outcome] of [
    ["A", "pen-scored"],
    ["B", "pen-missed"],
    ["A", "pen-scored"],
    ["B", "pen-missed"],
    ["A", "pen-scored"],
    ["B", "pen-missed"],
  ] as const) {
    await page.getByTestId(`side-${side}`).click({ force: true });
    await page.getByTestId(outcome).click({ force: true });
    await page.waitForTimeout(200);
  }
  await waitForRow(page, "football", id, (d) => (d.events as { kind: string }[]).filter((e) => e.kind === "shootout").length === 6);

  // Leave the site entirely and come back: it must rebuild from Postgres.
  await page.goto("/");
  await page.goto(`/football/${id}/score`);
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await expect(page.getByTestId("pens-A")).toContainText("3");
  await expect(page.getByTestId("football-period")).toHaveText("Penalties");
  await shot(page, "after-reload");

  await confirmTap(page, "close-football");
  await expect(page.getByTestId("football-status")).toContainText("Final");
  // The thing the result module exists for, end to end against a real database.
  await expect(page.getByTestId("football-result")).toHaveText(`Drawn 1–1. ${teamA} won 3–0 on penalties.`);
  const closed = await waitForRow(page, "football", id, (d) => d.status === "closed");
  expect((closed.events as unknown[]).length).toBe(9);
  await shot(page, "final");

  const res = await page.request.get(
    `${SUPABASE_URL}/rest/v1/documents?collection=eq.football&data->sides->A->>name=eq.${encodeURIComponent(teamA)}&select=id`,
    { headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}` } },
  );
  expect(await res.json()).toEqual([{ id }]);
});

test("a spectator with no account sees the finished football match", async ({ page, browser }) => {
  await signInForReal(page, SCORER_A);

  const teamA = unique("Gujarat FC");
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill(teamA);
  await page.getByTestId("team-b").fill("Odisha FC");
  await page.getByTestId("squad-a").fill("9 Sunil");
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/football/")[1].split("/")[0];

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-football").click({ force: true });
  await page.getByTestId("panel-goal").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await page.getByTestId("scorer-picker").getByRole("button", { name: /Sunil/ }).click({ force: true });
  await page.getByTestId("record-goal").click({ force: true });
  await confirmTap(page, "close-football");
  await waitForRow(page, "football", id, (d) => d.status === "closed");

  const guest = await browser.newContext();
  const guestPage = await guest.newPage();
  // The base URL rather than a hardcoded localhost: a new context does not inherit baseURL, and
  // hardcoding it meant this test quietly checked whatever was running locally even when the run
  // was pointed at a deployment.
  const base = test.info().project.use.baseURL ?? "http://localhost:3125";
  await guestPage.goto(`${base}/football/${id}`);
  await expect(guestPage.getByTestId("football-result")).toHaveText(/ won 1–0$/);
  // A finished match opens on the summary; commentary is one tab away, for a guest too.
  await guestPage.getByTestId("tab-commentary").click();
  await expect(guestPage.getByTestId("football-feed")).toContainText("Sunil");
  await expect(guestPage.getByTestId("panel-goal")).toHaveCount(0);
  await guest.close();
});
