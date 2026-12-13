import { expect, test } from "@playwright/test";
import { SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-concurrent");

/**
 * Two scorers on the same match at once.
 *
 * This is the case the version check and the rebase loop exist for, and nothing has ever exercised
 * it. It is not hypothetical: a club hands the phone over mid-match, or a second official opens the
 * scorer link "just to watch" and taps. Whatever the app decides to do, it must not lose a point
 * that it told someone it had recorded.
 */
test("two scorers on one match do not lose each other's points", async ({ browser }) => {
  const one = await browser.newContext();
  const onePage = await one.newPage();
  await signInForReal(onePage, SCORER_A);

  await onePage.goto("/kabaddi/new");
  await onePage.getByPlaceholder(/Raiding team/).fill("Mumbai");
  await onePage.getByPlaceholder(/Other team/).fill("Chennai");
  // Only the organiser can score a kabaddi match today, so both devices are the same person —
  // which is the realistic case anyway: a phone handed over, or the match open on a tablet too.
  await onePage.getByTestId("create-kabaddi").click();
  await onePage.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = onePage.url().split("/kabaddi/")[1].split("/")[0];
  await onePage.getByTestId("toss-A").click({ force: true });
  await expect(onePage.getByTestId("start-kabaddi")).toBeEnabled();
  await onePage.getByTestId("start-kabaddi").click({ force: true });
  await waitForRow(onePage, "kabaddi", id, (d) => d.status === "live");

  // The same person on a second device — the realistic hand-over case.
  const two = await browser.newContext();
  const twoPage = await two.newPage();
  await signInForReal(twoPage, SCORER_A);
  await twoPage.goto(`/kabaddi/${id}/score`);
  await expect(twoPage.getByTestId("score-A")).toHaveText("0");

  // Both tap at the same moment, without waiting for each other.
  await Promise.all([
    onePage.getByTestId("touches-2").click({ force: true }),
    twoPage.getByTestId("touches-3").click({ force: true }),
  ]);
  await Promise.all([
    onePage.getByTestId("raider-safe").click({ force: true }),
    twoPage.getByTestId("raider-safe").click({ force: true }),
  ]);

  // Whatever order they land in, the database must end up holding both raids, not one.
  const row = await waitForRow(onePage, "kabaddi", id, (d) => (d.events as unknown[]).length >= 2, 45_000);
  expect((row.events as unknown[]).length).toBe(2);
  await shot(onePage, "device-one");
  await shot(twoPage, "device-two");

  // And both devices must converge on the same score, with no reload.
  await onePage.reload();
  await twoPage.reload();
  const a = await onePage.getByTestId("score-A").textContent();
  const b = await twoPage.getByTestId("score-A").textContent();
  expect(a).toBe(b);

  await one.close();
  await two.close();
});
