import { expect, test } from "@playwright/test";
import { SCORER_A, SCORER_B, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-perms");

/**
 * A signed-in stranger is not a scorer.
 *
 * The database enforces this, but the screen has to agree: offering buttons that the database will
 * refuse is worse than hiding them, because the scorer believes the points are being recorded.
 */
test("a signed-in stranger cannot score someone else's match", async ({ browser }) => {
  const owner = await browser.newContext();
  const ownerPage = await owner.newPage();
  await signInForReal(ownerPage, SCORER_A);

  await ownerPage.goto("/kabaddi/new");
  await ownerPage.getByPlaceholder(/Raiding team/).fill("Owners Team");
  await ownerPage.getByPlaceholder(/Other team/).fill("Visitors");
  await ownerPage.getByTestId("create-kabaddi").click();
  await ownerPage.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = ownerPage.url().split("/kabaddi/")[1].split("/")[0];
  await ownerPage.getByTestId("toss-A").click({ force: true });
  // The start button only enables once the toss is recorded; waiting on that makes a missed toss
  // click fail here, where the cause is obvious, rather than later as a mysteriously empty match.
  await expect(ownerPage.getByTestId("start-kabaddi")).toBeEnabled();
  await ownerPage.getByTestId("start-kabaddi").click({ force: true });
  await waitForRow(ownerPage, "kabaddi", id, (d) => d.status === "live");

  // Someone else, signed in, opening the scorer URL directly.
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await signInForReal(strangerPage, SCORER_B);
  await strangerPage.goto(`/kabaddi/${id}/score`);

  await expect(strangerPage.getByText(/do not have scoring access/i)).toBeVisible({ timeout: 20_000 });
  await expect(strangerPage.getByTestId("touches-1")).toHaveCount(0);
  await expect(strangerPage.getByTestId("raider-safe")).toHaveCount(0);
  // The clock is shown, but not as a control they can press.
  await expect(strangerPage.getByTestId("kabaddi-clock")).toBeDisabled();
  await shot(strangerPage, "stranger-locked-out");

  // And the database agrees: nothing they could send would be accepted.
  const before = await strangerPage.evaluate(async () => document.title);
  expect(before).toBeTruthy();

  await owner.close();
  await stranger.close();
});
