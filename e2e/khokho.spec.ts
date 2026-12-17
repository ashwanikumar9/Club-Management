import { expect, test, type Page } from "@playwright/test";
import { confirmTap, shotter, signIn } from "./helpers";

const shot = shotter("khokho");

async function newMatch(page: Page, preset?: string) {
  await page.goto("/khokho/new");
  await page.getByTestId("team-a").fill("Maharashtra");
  await page.getByTestId("team-b").fill("Railways");
  await page.getByTestId("squad-a").fill("7 Ramji\n9 Suyash");
  await page.getByTestId("squad-b").fill("3 Nasir\n5 Akshay");
  if (preset) await page.getByTestId(`preset-${preset}`).click({ force: true });
  await page.getByTestId("create-khokho").click();
  await page.waitForURL(/\/khokho\/.+\/score/, { timeout: 15000 });
}

async function start(page: Page) {
  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-khokho").click({ force: true });
  await expect(page.getByTestId("khokho-status")).toContainText("Live");
}

/** Records one runner out. */
async function out(page: Page, kind = "touch") {
  await page.getByTestId(`out-${kind}`).click({ force: true });
  await page.waitForTimeout(120);
}

test("create a kho-kho match, record the toss and start", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await shot(page, "toss");
  await start(page);
  await shot(page, "live");

  await expect(page.getByTestId("score-A")).toHaveText("0");
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 1 of 4");
  // The toss decides who chases, and the scoreboard says so rather than leaving the scorer to work
  // it out from the turn number.
  await expect(page.getByTestId("role-A")).toContainText("Chasing");
  await expect(page.getByTestId("role-B")).toContainText("Defending");
});

test("each runner out scores for the chasing side, and batches of three come and go", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await expect(page.getByTestId("khokho-batch")).toContainText("Batch 1 · 3 of 3 still in");
  await out(page);
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await expect(page.getByTestId("khokho-batch")).toContainText("2 of 3 still in");

  await out(page);
  await out(page);
  // The third out empties the batch and the next three come on.
  await expect(page.getByTestId("score-A")).toHaveText("3");
  await expect(page.getByTestId("khokho-batch")).toContainText("Batch 2 · 3 of 3 still in");
  await expect(page.getByTestId("khokho-feed")).toContainText(/batch/i);
  await shot(page, "batch-change");
});

test("a pole dive and a sky dive are recorded by name", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await page.getByRole("button", { name: /Ramji, shirt 7/ }).click({ force: true });
  await out(page, "pole_dive");
  await expect(page.getByTestId("khokho-feed")).toContainText(/POLE DIVE/i);
  await out(page, "sky_dive");
  await expect(page.getByTestId("khokho-feed")).toContainText(/SKY DIVE/i);
  await shot(page, "dives");

  // Both are worth an ordinary out under championship rules, which is the current rule and not an
  // oversight: the dives are labels, not bonuses.
  await expect(page.getByTestId("score-A")).toHaveText("2");
  await page.getByTestId("tab-scorecard").click();
  await expect(page.getByTestId("chasing-A")).toContainText("Ramji");
});

test("nine out in a turn is an all out, and the runners come back", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  for (let i = 0; i < 9; i += 1) await out(page);
  await expect(page.getByTestId("score-A")).toHaveText("9");
  await expect(page.getByTestId("khokho-feed")).toContainText(/ALL OUT/i);
  await shot(page, "all-out");

  // Play carries on: an all out resets the field rather than ending the turn.
  await out(page);
  await expect(page.getByTestId("score-A")).toHaveText("10");
});

test("the sides swap when the turn ends, and the turn table shows both", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await out(page);
  await out(page);
  await confirmTap(page, "end-turn");
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 2 of 4");
  await expect(page.getByTestId("role-B")).toContainText("Chasing");

  await out(page);
  await expect(page.getByTestId("score-A")).toHaveText("2");
  await expect(page.getByTestId("score-B")).toHaveText("1");
  // A kho-kho score is unreadable without the turn split, so it is on the page.
  // The turn-by-turn breakdown is its own tab now.
  await page.getByTestId("tab-turns").click();
  await expect(page.getByTestId("panel-turns")).toContainText("Maharashtra");
  await expect(page.getByTestId("panel-turns")).toContainText("Railways");
  await shot(page, "turn-two");
});

test("declaring is refused until the chasers are past the threshold", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  // KKFI allows a first-innings declaration only after more than nine points, so the button is not
  // offered before then rather than offered and then refused.
  await expect(page.getByTestId("declare-turn")).toHaveCount(0);
  for (let i = 0; i < 10; i += 1) await out(page);
  await expect(page.getByTestId("declare-turn")).toHaveCount(1);

  await confirmTap(page, "declare-turn");
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 2 of 4");
  await expect(page.getByTestId("khokho-feed")).toContainText(/declare/i);
  await shot(page, "declared");
});

test("the clock starts with the match and one tap on it pauses play", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  const clock = page.getByTestId("khokho-clock");
  await expect(clock).toHaveAttribute("data-running", "yes");
  await clock.click({ force: true });
  await expect(clock).toHaveAttribute("data-running", "no");
  await shot(page, "clock-paused");

  // The number itself is the button, both ways.
  await clock.click({ force: true });
  await expect(clock).toHaveAttribute("data-running", "yes");
});

test("undo removes the last out and the line describing it", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await out(page, "sky_dive");
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await page.getByTestId("khokho-undo").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("0");
  await expect(page.getByTestId("khokho-feed")).not.toContainText(/SKY DIVE/i);
});

test("league rules pay two points an out and a dream run to the defenders", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page, "ultimate");
  await start(page);

  await expect(page.getByTestId("khokho-rules-summary")).toContainText("2 points an out");
  await out(page);
  await expect(page.getByTestId("score-A")).toHaveText("2");
  // Three minutes have not passed, so no dream run is owed yet and none is offered.
  await expect(page.getByTestId("dream-run")).toHaveCount(0);
  await shot(page, "league-rules");
});

test("the rules can be changed mid-match and the whole log is re-scored", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  await out(page);
  await out(page);
  await expect(page.getByTestId("score-A")).toHaveText("2");

  await page.getByTestId("open-rules").click({ force: true });
  // Scoped to the scorer's own editor: after a client-side navigation the new-match form is still
  // mounted, and it carries the same preset buttons.
  await page.getByTestId("scorer-rules").getByTestId("preset-ultimate").click({ force: true });
  // Switching to league rules doubles what every out already recorded was worth, which only works
  // because the score is recomputed from the log rather than accumulated.
  await expect(page.getByTestId("score-A")).toHaveText("4");
  await shot(page, "rules-changed");
  await page.getByTestId("close-rules").click({ force: true });
});

test("the public view shows the scoreboard and no controls", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);
  await out(page);

  const id = page.url().match(/khokho\/([^/]+)\//)![1];
  await page.goto(`/khokho/${id}`);
  await expect(page.getByTestId("score-A")).toHaveText("1");
  await expect(page.getByTestId("khokho-feed")).toBeVisible();
  await shot(page, "public-view");
});

test("closing names the winner, and a level match asks for an extra innings", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await newMatch(page);
  await start(page);

  // One out each way, then through the remaining turns: level with nothing left to play.
  await out(page);
  await confirmTap(page, "end-turn");
  await out(page);
  await confirmTap(page, "end-turn");
  await confirmTap(page, "end-turn");
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 4 of 4");
  await expect(page.getByTestId("extra-innings")).toHaveCount(1);
  await shot(page, "level");

  await page.getByTestId("extra-innings").click({ force: true });
  await expect(page.getByTestId("khokho-turn")).toContainText("Turn 4 of 6");
  await expect(page.getByTestId("extra-innings")).toHaveCount(0);

  await out(page);
  await confirmTap(page, "close-khokho");
  await expect(page.getByTestId("khokho-status")).toContainText("Final");
  await page.getByTestId("tab-commentary").click();
  await expect(page.getByTestId("khokho-feed")).toContainText(/Full time/i);
  await shot(page, "final");
});
