import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal } from "./helpers";

const shot = shotter("remote-sync");

/**
 * A kabaddi match must be visible to a second device.
 *
 * This is the whole point of the database. The prototype suite cannot see this at all: there, one
 * browser is the only world there is, so a match that never leaves the device still looks fine.
 */
test("a kabaddi match opens on a second device", async ({ browser }) => {
  const scorer = await browser.newContext();
  const scorerPage = await scorer.newPage();
  await signInForReal(scorerPage, SCORER_A);

  await scorerPage.goto("/kabaddi/new");
  await scorerPage.getByPlaceholder(/Raiding team/).fill("Jaipur Pink Panthers");
  await scorerPage.getByPlaceholder(/Other team/).fill("Dabang Delhi");
  await scorerPage.getByTestId("create-kabaddi").click();
  await scorerPage.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = scorerPage.url().split("/kabaddi/")[1].split("/")[0];

  await scorerPage.getByTestId("toss-A").click({ force: true });
  await scorerPage.getByTestId("start-kabaddi").click({ force: true });
  await scorerPage.getByTestId("touches-2").click({ force: true });
  await scorerPage.getByTestId("raider-safe").click({ force: true });
  await expect(scorerPage.getByTestId("score-A")).toHaveText("2");
  await scorerPage.waitForTimeout(2000); // let the write land

  // A spectator on a different device, with nothing in their browser storage.
  const spectator = await browser.newContext();
  const spectatorPage = await spectator.newPage();
  await spectatorPage.goto(`/kabaddi/${id}`);
  await expect(spectatorPage.getByText(/does not exist/i)).toHaveCount(0);
  await expect(spectatorPage.getByTestId("score-A")).toHaveText("2", { timeout: 20_000 });
  await shot(spectatorPage, "spectator-sees-match");

  // And a further point must reach them live, without a reload. Raids alternate, so this one is
  // Dabang Delhi's: the point lands on side B.
  await scorerPage.getByTestId("touches-1").click({ force: true });
  await scorerPage.getByTestId("raider-safe").click({ force: true });
  await expect(spectatorPage.getByTestId("score-B")).toHaveText("1", { timeout: 25_000 });
  await shot(spectatorPage, "live-update");

  await scorer.close();
  await spectator.close();
});
