import { expect, test, type Page } from "@playwright/test";
import { confirmTap, shotter, signIn } from "./helpers";

const shot = shotter("cricket");

/**
 * Cricket, end to end, the way a club scorer meets it: create the match at the ground, do the toss,
 * put the openers in, bowl an over, and watch the card build itself.
 *
 * The specs cover the engine; what these cover is the screen refusing to let a scorer get ahead of
 * itself — no ball before the openers are named, no over before a bowler is chosen — because that
 * refusal is the whole reason a card scored on a phone can be trusted.
 */
async function newMatch(page: Page, preset?: string) {
  await page.goto("/cricket/new");
  await page.getByTestId("team-a").fill("Patna Pirates");
  await page.getByTestId("team-b").fill("Bengal Warriors");
  await page.getByTestId("squad-a").fill("7 Dhoni\n18 Kohli\n45 Rohit\n10 Sachin");
  await page.getByTestId("squad-b").fill("93 Bumrah\n8 Jadeja\n99 Shami\n1 Rahul");
  if (preset) await page.getByTestId(`preset-${preset}`).click({ force: true });
  await page.getByTestId("create-cricket").click();
  await page.waitForURL(/\/cricket\/.+\/score/, { timeout: 15000 });
}

/** The toss, then the first ball's worth of setup: openers and a bowler. */
async function start(page: Page) {
  await page.getByTestId("toss-A-bat").click({ force: true });
  await confirmTap(page, "start-match");
  await expect(page.getByTestId("cricket-status")).toContainText("Live");
}

async function openers(page: Page) {
  const picker = page.getByTestId("batter-pick");
  await picker.getByRole("button", { name: /Dhoni/ }).click({ force: true });
  await picker.getByRole("button", { name: /Kohli/ }).click({ force: true });
}

async function bowler(page: Page, name: RegExp) {
  await page.getByTestId("bowler-panel").getByRole("button", { name }).click({ force: true });
}

const runs = async (page: Page, n: number) => {
  await page.getByTestId(`runs-${n}`).click({ force: true });
  await page.waitForTimeout(100);
};

test("create a cricket match, do the toss and start", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await expect(page.getByTestId("toss-panel")).toBeVisible();
  await shot(page, "toss");
  await page.getByTestId("toss-A-bat").click({ force: true });
  await expect(page.getByTestId("batting-first")).toContainText("Patna Pirates");
  await confirmTap(page, "start-match");
  await expect(page.getByTestId("cricket-status")).toContainText("Live");
  await shot(page, "live");
});

test("the screen asks for the openers and the bowler before it takes a ball", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  // No scoring pad until somebody is at the crease.
  await expect(page.getByTestId("batters-panel")).toBeVisible();
  await expect(page.getByTestId("scoring-pad")).toHaveCount(0);

  await page.getByTestId("batter-pick").getByRole("button", { name: /Dhoni/ }).click({ force: true });
  await expect(page.getByTestId("striker-chosen")).toContainText("Dhoni");
  await page.getByTestId("batter-pick").getByRole("button", { name: /Kohli/ }).click({ force: true });

  // Still no pad: nobody is bowling.
  await expect(page.getByTestId("bowler-panel")).toBeVisible();
  await expect(page.getByTestId("scoring-pad")).toHaveCount(0);
  await shot(page, "bowler");

  await bowler(page, /Bumrah/);
  await expect(page.getByTestId("scoring-pad")).toBeVisible();
  await expect(page.getByTestId("at-crease-striker")).toContainText("Dhoni");
  await expect(page.getByTestId("current-bowler")).toContainText("Bumrah");
});

test("runs, the strike, and the over strip", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);

  await runs(page, 4);
  await expect(page.getByTestId("cricket-score")).toHaveText("4/0");
  // A boundary is not run, so the strike does not change.
  await expect(page.getByTestId("at-crease-striker")).toContainText("Dhoni");

  await runs(page, 1);
  await expect(page.getByTestId("cricket-score")).toHaveText("5/0");
  // One run swaps the ends.
  await expect(page.getByTestId("at-crease-striker")).toContainText("Kohli");

  await expect(page.getByTestId("this-over")).toContainText("4");
  await expect(page.getByTestId("cricket-overs")).toContainText("0.2");
  await shot(page, "scoring");
});

test("a wide costs a run but not a ball, in one tap", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);

  // One tap: a wide is too common to cost a confirm.
  await page.getByTestId("panel-extra").click();
  await page.getByTestId("extra-wide").click({ force: true });
  await page.waitForTimeout(150);

  await expect(page.getByTestId("cricket-score")).toHaveText("1/0");
  await expect(page.getByTestId("cricket-overs")).toContainText("0 /");
  await expect(page.getByTestId("this-over")).toContainText("wd");
});

test("a bye with runs taken is recorded runs-first", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);

  await page.getByTestId("panel-extra").click();
  await page.getByTestId("extra-runs-2").click({ force: true });
  await page.getByTestId("extra-leg_bye").click({ force: true });
  await page.waitForTimeout(150);

  await expect(page.getByTestId("cricket-score")).toHaveText("2/0");
  // A leg bye is a legal delivery, so the over moves on.
  await expect(page.getByTestId("cricket-overs")).toContainText("0.1");
  await expect(page.getByTestId("this-over")).toContainText("2lb");
});

test("the scoreboard does not print the score twice", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);
  await runs(page, 4);

  // The big number says 4/0; the line under it has nothing to add in a first innings.
  await expect(page.getByTestId("cricket-score")).toHaveText("4/0");
  await expect(page.getByTestId("cricket-state")).toHaveCount(0);
});

test("a wicket, with the fielder, reads on the card", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);

  await page.getByTestId("panel-wicket").click();
  await page.getByTestId("how-caught").click({ force: true });
  await page.getByTestId("fielder-pick").getByRole("button", { name: /Jadeja/ }).click({ force: true });
  await confirmTap(page, "record-wicket");

  await expect(page.getByTestId("cricket-score")).toHaveText("0/1");
  await shot(page, "wicket");

  // The next batter is asked for, and the card shows how the last one went.
  await expect(page.getByTestId("batters-panel")).toBeVisible();
  await page.getByTestId("tab-scorecard").click();
  await expect(page.getByTestId("batting-1")).toContainText("c Jadeja b Bumrah");
});

test("the over ends, the ends change, and a new bowler is required", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);

  for (let i = 0; i < 6; i++) await runs(page, 0);

  await expect(page.getByTestId("cricket-overs")).toContainText("1 /");
  await expect(page.getByTestId("bowler-panel")).toBeVisible();
  // The ends changed at the end of the over.
  await expect(page.getByTestId("at-crease-striker")).toContainText("Kohli");
  // The bowler who just bowled cannot bowl again, and the screen says why.
  await expect(page.getByTestId("bowler-panel")).toContainText("bowled the last over");
});

test("undo takes the last ball back out of the score", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);

  await runs(page, 6);
  await expect(page.getByTestId("cricket-score")).toHaveText("6/0");
  await confirmTap(page, "cricket-undo");
  await expect(page.getByTestId("cricket-score")).toHaveText("0/0");
});

test("the tabs are all there and the commentary reads neutrally", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);
  await runs(page, 4);

  for (const key of ["info", "commentary", "scorecard", "overs", "summary", "stats", "squads"]) {
    await expect(page.getByTestId(`tab-${key}`)).toBeVisible();
  }

  await page.getByTestId("tab-commentary").click();
  // Names the batter and says what happened; no side is called the better one.
  await expect(page.getByTestId("commentary-big").first()).toContainText("Dhoni");
  await shot(page, "commentary");

  await page.getByTestId("tab-info").click();
  await expect(page.getByTestId("info-tab")).toContainText("Patna Pirates won the toss");
});

test("a cricket match shows up on the home list with its overs", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await openers(page);
  await bowler(page, /Bumrah/);
  await runs(page, 4);

  await page.goto("/");
  await expect(page.getByTestId("live-now")).toContainText("Patna Pirates");
  // The card carries the innings line, not a bare number of runs.
  await expect(page.getByTestId("live-now")).toContainText("4/0 (0.1)");
  await shot(page, "home");
});
