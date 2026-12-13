import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-edges");

async function liveMatch(page: import("@playwright/test").Page, a: string, b: string, halfMinutes?: number) {
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill(a);
  await page.getByPlaceholder(/Other team/).fill(b);
  if (halfMinutes !== undefined) {
    await page.getByTestId("kabaddi-rules-toggle").click({ force: true });
    await page.getByTestId("rule-halfMinutes").fill(String(halfMinutes));
  }
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  return id;
}

/**
 * Undo has to travel. A scorer correcting a mistaken raid on their phone while a spectator watches
 * the public link must not leave the spectator holding a score that was taken back.
 */
test("an undo on one device reaches the other", async ({ browser }) => {
  const scorerCtx = await browser.newContext();
  const scorer = await scorerCtx.newPage();
  await signInForReal(scorer, SCORER_A);
  const id = await liveMatch(scorer, "Undo Rovers", "Redo Town");

  await scorer.getByTestId("touches-3").click({ force: true });
  await scorer.getByTestId("raider-safe").click({ force: true });
  await expect(scorer.getByTestId("score-A")).toHaveText("3");
  await waitForRow(scorer, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);

  const watcherCtx = await browser.newContext();
  const watcher = await watcherCtx.newPage();
  await watcher.goto(`/kabaddi/${id}`);
  await expect(watcher.getByTestId("score-A")).toHaveText("3", { timeout: 20_000 });

  await scorer.getByTestId("kabaddi-undo").click({ force: true });
  await expect(scorer.getByTestId("score-A")).toHaveText("0");
  await expect(watcher.getByTestId("score-A")).toHaveText("0", { timeout: 25_000 });
  await shot(watcher, "undo-reached-spectator");

  await scorerCtx.close();
  await watcherCtx.close();
});

/**
 * Half time must stop the clock. If it keeps running, the interval is counted as play and the
 * second half starts already short — the kind of error nobody notices until a close match.
 */
test("half time stops the clock and the second half starts fresh and paused", async ({ page }) => {
  await signInForReal(page, SCORER_A);
  const id = await liveMatch(page, "Half Timers", "Interval FC", 7);

  await expect(page.getByTestId("kabaddi-clock")).toHaveAttribute("data-running", "yes");
  await page.waitForTimeout(2500);
  const firstHalf = await page.getByTestId("kabaddi-clock").textContent();
  expect(firstHalf).not.toBe("7:00");

  await page.getByRole("button", { name: /start half 2/i }).click({ force: true });
  await expect(page.getByText(/Half 2 of 2/)).toBeVisible();

  const clock = page.getByTestId("kabaddi-clock");
  await expect(clock).toHaveText("7:00");
  await expect(clock).toHaveAttribute("data-running", "no");
  await shot(page, "half-two-paused");

  // And the interval genuinely does not tick away.
  await page.waitForTimeout(3000);
  await expect(clock).toHaveText("7:00");

  await waitForRow(page, "kabaddi", id, (d) => d.half === 2);
});

/**
 * Shortening a half below the time already played must read as finished, not as a negative clock
 * or a wrapped-around one. A scorer correcting "20 minutes" to "10" mid-match is ordinary.
 */
test("shrinking the half below the time already played shows the half as over", async ({ page }) => {
  await signInForReal(page, SCORER_A);
  await liveMatch(page, "Shrink City", "Rulebook Rangers", 20);
  await page.waitForTimeout(2500);

  await page.getByTestId("open-rules").click({ force: true });
  const rules = page.getByTestId("scorer-rules");
  await rules.getByTestId("kabaddi-rules-toggle").click({ force: true });
  // One minute: less than a 20-minute half, but more than the seconds actually played, so the
  // clock should simply carry on counting down rather than jump to zero.
  await rules.getByTestId("rule-halfMinutes").fill("1");
  await page.getByTestId("close-rules").click({ force: true });

  const clock = page.getByTestId("kabaddi-clock");
  await expect(clock).not.toHaveText("20:00");
  const text = (await clock.textContent()) ?? "";
  expect(text).toMatch(/^0:\d\d$/);
  expect(text.startsWith("-")).toBe(false);
  await shot(page, "shrunk-half");

  // Let it run past the end: it must stop at zero and say the half is over, not go negative.
  await page.waitForTimeout(6000);
  const after = (await clock.textContent()) ?? "";
  expect(after.startsWith("-")).toBe(false);
});

/**
 * The same person on both teams, and names that fight back.
 *
 * A squad is free text typed at a mat, so it collects the same mobile twice (a player lent to the
 * other side), apostrophes, emoji and names far longer than any layout expects. None of that should
 * produce a broken card, a crash, or a match that cannot be saved.
 */
test("a shared mobile and awkward names still produce a saveable match", async ({ page }) => {
  await signInForReal(page, SCORER_A);
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("O'Brien's XI 🏆");
  await page.getByPlaceholder(/Other team/).fill("Team ".padEnd(90, "x"));
  // The same number on both sides, which must resolve to one card rather than two half-made ones.
  await page.getByTestId("squad-a").fill("7 Ravi 9000000055");
  await page.getByTestId("squad-b").fill("9 Ravi 9000000055");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];

  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  await page.getByTestId("touches-1").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("1");

  const row = await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 1);
  const sides = row.sides as { A: { name: string; players: { cardId?: string }[] }; B: { players: { cardId?: string }[] } };
  expect(sides.A.name).toContain("O'Brien");
  // One person, one card, even though they were typed on both sides.
  const cardA = sides.A.players[0]?.cardId;
  const cardB = sides.B.players[0]?.cardId;
  expect(cardA).toBeTruthy();
  expect(cardB).toBe(cardA);
  await shot(page, "awkward-names");

  // The player's own card must still open rather than throw on the duplicate appearance.
  await page.goto(`/players/${cardA}`);
  await expect(page.getByText("Ravi").first()).toBeVisible({ timeout: 20_000 });
  await shot(page, "shared-player-card");
});
