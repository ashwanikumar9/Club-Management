import { expect, test } from "@playwright/test";
import { SCORER_A, SCORER_B, confirmTap, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-cricket");

/**
 * Cricket against the real database.
 *
 * For a brand new collection the first thing to prove is that Postgres accepts it at all. The
 * `documents` table carries a CHECK constraint enumerating collection names, and until a migration
 * adds 'cricket' every write is refused while the screen keeps showing a perfect scoreboard — which
 * is exactly how kho-kho once shipped broken. So the first assertion is simply that the row exists.
 *
 * The second thing worth proving here and nowhere else: the ball log survives the round trip. The
 * prototype suite keeps everything in browser storage, where a document that Postgres would reject
 * still reads back perfectly.
 */
const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;

test("create, score and re-read a cricket match", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  const teamA = unique("Patna");
  await page.goto("/cricket/new");
  await page.getByTestId("team-a").fill(teamA);
  await page.getByTestId("team-b").fill("Bengal");
  await page.getByTestId("squad-a").fill("7 Dhoni 9000000071\n18 Kohli 9000000072\n45 Rohit");
  await page.getByTestId("squad-b").fill("93 Bumrah 9000000073\n8 Jadeja 9000000074");
  // A shorter format, to prove the rules are stored rather than just held in the form.
  await page.getByTestId("preset-t10").click({ force: true });
  await page.getByTestId("create-cricket").click();
  await page.waitForURL(/\/cricket\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/cricket/")[1].split("/")[0];

  const created = await waitForRow(page, "cricket", id, (d) => d.sport === "cricket");
  expect((created.rules as { oversPerInnings: number }).oversPerInnings).toBe(10);

  // The toss, then the openers and the bowler.
  await page.getByTestId("toss-A-bat").click({ force: true });
  await confirmTap(page, "start-match");
  await expect(page.getByTestId("cricket-status")).toContainText("Live");

  const batters = page.getByTestId("batter-pick");
  await batters.getByRole("button", { name: /Dhoni/ }).click({ force: true });
  await batters.getByRole("button", { name: /Kohli/ }).click({ force: true });
  await page.getByTestId("bowler-panel").getByRole("button", { name: /Bumrah/ }).click({ force: true });

  // A four, a single, a wide and a wicket — one of each kind of ball the log has to carry.
  await page.getByTestId("runs-4").click({ force: true });
  await page.getByTestId("runs-1").click({ force: true });
  await page.getByTestId("panel-extra").click({ force: true });
  await page.getByTestId("extra-wide").click({ force: true });
  await page.waitForTimeout(200);
  await expect(page.getByTestId("cricket-score")).toHaveText("6/0");

  await page.getByTestId("panel-wicket").click({ force: true });
  await page.getByTestId("how-caught").click({ force: true });
  await page.getByTestId("fielder-pick").getByRole("button", { name: /Jadeja/ }).click({ force: true });
  await confirmTap(page, "record-wicket");
  await expect(page.getByTestId("cricket-score")).toHaveText("6/1");
  await shot(page, "scored");

  // Four balls in the database, with the wicket carrying its fielder.
  const scored = await waitForRow(page, "cricket", id, (d) => {
    const balls = (d.events as { kind: string }[]).filter((e) => e.kind === "ball");
    return balls.length === 4;
  });
  const balls = (scored.events as { kind: string; wicket?: { how: string; fielderId?: string } }[]).filter(
    (e) => e.kind === "ball",
  );
  const wicket = balls.find((b) => b.wicket);
  expect(wicket?.wicket?.how).toBe("caught");
  expect(wicket?.wicket?.fielderId).toBeTruthy();

  // Re-reading from the database gives the same card, worked out again from the same balls.
  await page.goto(`/cricket/${id}`);
  await expect(page.getByTestId("cricket-score")).toHaveText("6/1");
  await page.getByTestId("tab-scorecard").click({ force: true });
  await expect(page.getByTestId("batting-1")).toContainText("c Jadeja b Bumrah");
  await shot(page, "reread");
});

/**
 * RLS for the new collection, which is the thing the prototype suite cannot see.
 *
 * Browser storage has no notion of who owns a document, so a scorer-access bug is invisible there
 * and only shows up against a real database with real policies. `can_write` is collection-agnostic
 * — it reads `organiser` and `scorers` off the document — but cricket is a new document shape, so
 * whether it actually satisfies that function is worth proving rather than assuming.
 */
test("a signed-in stranger can read a cricket match but not score it", async ({ browser }) => {
  const owner = await browser.newContext();
  const ownerPage = await owner.newPage();
  await signInForReal(ownerPage, SCORER_A);

  const teamA = unique("Ranchi");
  await ownerPage.goto("/cricket/new");
  await ownerPage.getByTestId("team-a").fill(teamA);
  await ownerPage.getByTestId("team-b").fill("Raipur");
  await ownerPage.getByTestId("squad-a").fill("1 Asha\n2 Bina");
  await ownerPage.getByTestId("squad-b").fill("1 Chitra\n2 Diya");
  await ownerPage.getByTestId("create-cricket").click();
  await ownerPage.waitForURL(/\/cricket\/.+\/score/, { timeout: 30_000 });
  const id = ownerPage.url().split("/cricket/")[1].split("/")[0];

  await ownerPage.getByTestId("toss-A-bat").click({ force: true });
  await confirmTap(ownerPage, "start-match");
  // Waiting for the row means the stranger below is reading something that really is in the
  // database, rather than failing because it was never written.
  await waitForRow(ownerPage, "cricket", id, (d) => d.status === "live");

  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await signInForReal(strangerPage, SCORER_B);
  await strangerPage.goto(`/cricket/${id}`);

  // They can follow the match: the scoreboard is public.
  await expect(strangerPage.getByTestId("cricket-score")).toBeVisible();
  await expect(strangerPage.locator(`text=${teamA}`).first()).toBeVisible();
  // But nothing is theirs to tap, there or on the scoring screen, which says why.
  await expect(strangerPage.getByTestId("scoring-pad")).toHaveCount(0);
  await strangerPage.goto(`/cricket/${id}/score`);
  await expect(strangerPage.locator("text=do not have scoring access")).toBeVisible();
  await expect(strangerPage.getByTestId("scoring-pad")).toHaveCount(0);
  await shot(strangerPage, "stranger");

  await owner.close();
  await stranger.close();
});
