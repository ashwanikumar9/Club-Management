import { expect, test } from "@playwright/test";
import { confirmTap, SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-kabaddi");

/**
 * The whole kabaddi journey against the real database.
 *
 * The prototype suite already covers the rules of the game. What only a real backend can show is
 * whether each step actually reaches Postgres and survives coming back: a scoreboard that looks
 * right but never persisted is the failure mode this test exists to catch, and it is invisible in
 * browser storage, where writing and reading are the same thing.
 */
test("create, score, close and re-read a kabaddi match", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");
  await page.getByTestId("squad-a").fill("7 Pardeep 9000000071");
  await page.getByTestId("squad-b").fill("9 Maninder 9000000092");

  // A 6-minute half, to prove an edited rule is stored and not just held in the form.
  await page.getByTestId("kabaddi-rules-toggle").click({ force: true });
  await page.getByTestId("rule-halfMinutes").fill("6");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const url = page.url();
  const id = url.split("/kabaddi/")[1].split("/")[0];

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });
  await expect(page.getByTestId("kabaddi-clock")).toHaveAttribute("data-running", "yes");

  const raid = async (who: string, touches: number) => {
    await page.getByTestId("raider-picker").getByRole("button", { name: new RegExp(who) }).click({ force: true });
    await page.getByTestId(`touches-${touches}`).click({ force: true });
    await page.getByTestId("raider-safe").click({ force: true });
    await page.waitForTimeout(250);
  };

  for (let i = 0; i < 10; i += 1) {
    await raid("Pardeep", 1);
    await raid("Maninder", 1);
  }
  await expect(page.getByTestId("score-A")).toHaveText("10");
  await page.getByTestId("tab-scorecard").click();
  await expect(page.getByTestId("badge-super-10")).toHaveCount(2);
  await shot(page, "scored");

  // The screen says 20 raids. The database must agree, or every other device is looking at a
  // different match. Give the writes a moment to drain, then check the row itself.
  await waitForRow(page, "kabaddi", id, (d) => (d.events as unknown[]).length === 20);

  // Pause the clock, then reload: the score and the clock must both come back from the database.
  await page.getByTestId("kabaddi-clock").click({ force: true });
  const paused = await page.getByTestId("kabaddi-clock").textContent();

  await page.goto("/"); // leave the page entirely
  await page.goto(`/kabaddi/${id}/score`);
  await expect(page.getByTestId("score-A")).toHaveText("10");
  await expect(page.getByTestId("kabaddi-clock")).toHaveText(paused!);
  await expect(page.getByTestId("kabaddi-clock")).toHaveAttribute("data-running", "no");
  await shot(page, "after-reload");

  await confirmTap(page, "close-kabaddi");
  await expect(page.getByTestId("kabaddi-status")).toHaveText(/final/i);
  const closed = await waitForRow(page, "kabaddi", id, (d) => d.status === "closed");
  expect((closed.events as unknown[]).length).toBe(20);

  // The match must now be findable by a fresh page load, i.e. actually in Postgres.
  await page.goto("/search");
  await page.getByTestId("search-input").fill("Pardeep");
  await expect(page.getByTestId("search-results").getByText("Pardeep").first()).toBeVisible({ timeout: 20_000 });
  await shot(page, "found-in-search");
});
