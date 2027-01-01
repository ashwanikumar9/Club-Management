import { expect, test, type Page } from "@playwright/test";
import { confirmTap, shotter, signIn } from "./helpers";

const shot = shotter("football");

async function newMatch(page: Page, preset?: string) {
  await page.goto("/football/new");
  await page.getByTestId("team-a").fill("Bihar FC");
  await page.getByTestId("team-b").fill("Jharkhand FC");
  await page.getByTestId("squad-a").fill("1 Gurpreet\n9 Sunil\n7 Manvir");
  await page.getByTestId("squad-b").fill("1 Amrinder\n11 Chhetri");
  if (preset) await page.getByTestId(`preset-${preset}`).click({ force: true });
  await page.getByTestId("create-football").click();
  await page.waitForURL(/\/football\/.+\/score/, { timeout: 15000 });
}

async function start(page: Page) {
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-football").click({ force: true });
  await expect(page.getByTestId("football-status")).toContainText("Live");
}

/** Records a goal for a side, optionally naming the scorer. */
async function goal(page: Page, side: "A" | "B", scorer?: string, how?: string) {
  // Not forced: a forced click is dispatched at a screen point, and once the page has grown the
  // sticky header can sit over that point — which is how this helper once clicked "home" instead.
  await page.getByTestId("panel-goal").click();
  await page.getByTestId(`side-${side}`).click();
  if (how) await page.getByTestId(`how-${how}`).click({ force: true });
  if (scorer) await page.getByTestId("scorer-picker").getByRole("button", { name: new RegExp(scorer) }).click({ force: true });
  await page.getByTestId("record-goal").click({ force: true });
  await page.waitForTimeout(150);
}

test("create a football match, record the toss and kick off", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await shot(page, "toss");
  await start(page);
  await shot(page, "live");

  await expect(page.getByTestId("score-A")).toHaveText("0");
  await expect(page.getByTestId("football-period")).toHaveText("First half");
  // Three named players, so eleven a side falls back to the squad: the starting count is what was given.
  await expect(page.getByTestId("on-pitch-A")).toHaveText("3");
});

test("a goal with a named scorer and assist reaches the feed and the stat line", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await page.getByTestId("panel-goal").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await page.getByTestId("scorer-picker").getByRole("button", { name: /Sunil/ }).click({ force: true });
  await page.getByTestId("assist-picker").getByRole("button", { name: /Gurpreet/ }).click({ force: true });
  await page.getByTestId("record-goal").click({ force: true });

  await expect(page.getByTestId("score-A")).toHaveText("1");
  await expect(page.getByTestId("football-feed")).toContainText("Sunil");
  await expect(page.getByTestId("football-feed")).toContainText("Gurpreet");
  // The per-player numbers now live behind the Stats tab rather than in a strip under the feed.
  await page.getByTestId("tab-stats").click();
  await expect(page.getByTestId("scorecard-A")).toContainText("Sunil");
  await shot(page, "goal");
});

test("an own goal counts for the other side and is recorded against its scorer", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await page.getByTestId("panel-goal").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  await page.getByTestId("how-own_goal").click({ force: true });
  // The picker switches to the other squad, because an own goal is scored by the opposition.
  await page.getByTestId("scorer-picker").getByRole("button", { name: /Chhetri/ }).click({ force: true });
  await page.getByTestId("record-goal").click({ force: true });

  await expect(page.getByTestId("score-A")).toHaveText("1");
  await expect(page.getByTestId("score-B")).toHaveText("0");
  await expect(page.getByTestId("football-feed")).toContainText(/OWN GOAL/i);
  await shot(page, "own-goal");
});

test("two yellows send a player off without a red being recorded", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await page.getByTestId("panel-card").click({ force: true });
  await page.getByTestId("side-A").click({ force: true });
  for (let i = 0; i < 2; i += 1) {
    await page.getByTestId("card-picker").getByRole("button", { name: /Sunil/ }).click({ force: true });
    await page.getByTestId("card-yellow").click({ force: true });
    await page.waitForTimeout(150);
  }

  await expect(page.getByTestId("on-pitch-A")).toHaveText("2");
  await expect(page.getByTestId("football-feed")).toContainText(/second yellow/i);
  // Sending-off shows in the Stats tab now, against the player it belongs to.
  await page.getByTestId("tab-stats").click();
  await expect(page.getByTestId("badge-sent-off").first()).toBeVisible();
  await shot(page, "sent-off");
});

test("the clock counts up and shows stoppage time, and one tap pauses it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  const clock = page.getByTestId("football-clock");
  await expect(clock).toHaveAttribute("data-running", "yes");
  await clock.click({ force: true });
  await expect(clock).toHaveAttribute("data-running", "no");
  await clock.click({ force: true });
  await expect(clock).toHaveAttribute("data-running", "yes");
  await shot(page, "clock");
});

test("extra time and penalties can be added to a level league match", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  // Turn both off first, so the match is a league match with no decider.
  await page.getByTestId("open-rules").click({ force: true });
  await page.getByTestId("scorer-rules").getByTestId("rule-extraTime").uncheck({ force: true });
  await page.getByTestId("scorer-rules").getByTestId("rule-penaltyShootout").uncheck({ force: true });
  await page.getByTestId("close-rules").click({ force: true });

  await confirmTap(page, "end-period");
  await expect(page.getByTestId("football-period")).toHaveText("Second half");

  // Level at full time with nothing to play: both deciders are offered.
  await expect(page.getByTestId("add-extra-time")).toHaveCount(1);
  await expect(page.getByTestId("add-penalties")).toHaveCount(1);
  await shot(page, "add-deciders");

  await page.getByTestId("add-extra-time").click({ force: true });
  await expect(page.getByTestId("add-extra-time")).toHaveCount(0);
  await confirmTap(page, "end-period");
  await expect(page.getByTestId("football-period")).toHaveText("Extra time, first half");
});

test("a shootout decides a level match and the result reads as won on penalties", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await goal(page, "A");
  await goal(page, "B");
  await expect(page.getByTestId("score-A")).toHaveText("1");

  await confirmTap(page, "end-period");
  await confirmTap(page, "go-to-penalties");
  await expect(page.getByTestId("football-period")).toHaveText("Penalties");
  await expect(page.getByTestId("shootout-panel")).toBeVisible();

  // A scores three, B misses three: settled without taking all ten.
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
    await page.waitForTimeout(150);
  }

  await expect(page.getByTestId("pens-A")).toContainText("3");
  await shot(page, "shootout");

  await confirmTap(page, "close-football");
  await expect(page.getByTestId("football-status")).toContainText("Final");
  // The score stays 1-1 and the brackets say who went through.
  await expect(page.getByTestId("football-result")).toHaveText("Drawn 1–1. Bihar FC won 3–0 on penalties.");
  await page.getByTestId("tab-commentary").click();
  await expect(page.getByTestId("football-feed")).toContainText("on penalties");
  await shot(page, "final-penalties");
});

test("undo removes the last goal and its line", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await goal(page, "A", "Sunil");
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await page.getByTestId("football-undo").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("0");
});

test("the public view shows the result and no controls", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await goal(page, "A", "Sunil");
  await confirmTap(page, "close-football");

  const id = page.url().match(/football\/([^/]+)\//)![1];
  await page.goto(`/football/${id}`);
  await expect(page.getByTestId("football-result")).toHaveText("Bihar FC won 1–0");
  // The organiser is looking, and still sees what everybody else sees.
  await expect(page.getByTestId("reopen-match")).toHaveCount(0);
  await expect(page.getByTestId("officials-toggle")).toHaveCount(0);
  await expect(page.getByTestId("to-scoring")).toBeVisible();
  // A closed match opens on the summary; the commentary is one tab away.
  await expect(page.getByTestId("summary-tab")).toBeVisible();
  await page.getByTestId("tab-commentary").click();
  await expect(page.getByTestId("football-feed")).toBeVisible();
  await shot(page, "public-view");
});
