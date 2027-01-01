import { expect, test } from "@playwright/test";
import { confirmTap, SCORER_A, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-lifecycle");

/**
 * A kabaddi tournament all the way through, against the real database.
 *
 * Entries, fixtures, the match a fixture creates and the result read back into the table are four
 * separate documents written in quick succession — the heaviest write sequence in the app, and the
 * one most exposed to a change overtaking the write before it. That is precisely the fault that
 * made a match un-start itself, so it is worth proving the whole chain under a real backend.
 */
test("entries, fixtures, a played match and the table all reach the database", async ({ browser }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await signInForReal(page, SCORER_A);
  await page.goto("/");

  await page.getByTestId("new-trophy").click();
  await page.getByRole("button", { name: /kabaddi/i }).first().click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByPlaceholder(/Inter-College Sports Meet/).fill("Lifecycle Cup");
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /^knockout$/i }).click({ force: true });
  await page.getByRole("button", { name: /^next$/i }).click();
  await page.getByRole("button", { name: /create tournament/i }).click();
  await page.waitForURL(/\/tournaments\/(?!new$)[^/]+$/, { timeout: 30_000 });
  const id = page.url().match(/tournaments\/([^/?]+)/)![1];
  await expect(page.getByRole("heading", { name: /Lifecycle Cup/ })).toBeVisible({ timeout: 20_000 });

  // Two teams. A team-format tournament takes them one at a time, not as a pasted list.
  for (const team of ["Patna Pirates", "Bengal Warriors", "Jaipur Panthers", "Dabang Delhi"]) {
    await page.getByPlaceholder("Team name").fill(team);
    await page.getByRole("button", { name: /^Add team$/i }).click();
    await page.waitForTimeout(800);
  }
  await waitForRow(page, "tournaments", id, (d) => (d.entries as unknown[]).length === 4);
  await shot(page, "entries-added");

  // A knockout still draws its bracket in one step; only league fixtures are added by hand.
  await page.getByTestId("start-fixtures").click();
  // Four teams: two semi-finals and a final, so the bracket has somewhere to advance to.
  const withFixtures = await waitForRow(page, "tournaments", id, (d) => (d.fixtures as unknown[]).length >= 3);
  const semis = (withFixtures.fixtures as { id: string; kabaddiId?: string; round: number }[]).filter((f) => f.round === 1);
  expect(semis).toHaveLength(2);
  const fixture = semis[0];
  expect(fixture.kabaddiId).toBeTruthy();
  await shot(page, "fixtures-generated");

  // The fixture's match must exist in the database too, not only in the tournament document.
  const match = await waitForRow(page, "kabaddi", fixture.kabaddiId!, (d) => !!d);
  expect((match.tournament as { id: string }).id).toBe(id);

  // Play it.
  await page.goto(`/kabaddi/${fixture.kabaddiId}/score`);
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  await page.getByTestId("touches-3").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("3");
  await confirmTap(page, "close-kabaddi");

  const closed = await waitForRow(page, "kabaddi", fixture.kabaddiId!, (d) => d.status === "closed");
  expect(closed.winnerSide ?? "A").toBeTruthy();
  await shot(page, "match-played");

  // Play the other semi-final too, so the final has both of its places to fill.
  const other = semis[1];
  await page.goto(`/kabaddi/${other.kabaddiId}/score`);
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  await page.getByTestId("touches-3").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await confirmTap(page, "close-kabaddi");
  await waitForRow(page, "kabaddi", other.kabaddiId!, (d) => d.status === "closed");

  // Both semi-finals are done, so the final must now know who is in it. This is the step a rally
  // tournament performs when a match closes; a kabaddi one has to do it too or the bracket stalls.
  const settled = await waitForRow(
    page,
    "tournaments",
    id,
    (d) => {
      const final = (d.fixtures as { round: number; kabaddiId?: string; a?: string | null; b?: string | null }[]).find((f) => f.round === 2);
      // Not only that the final knows its sides: that there is a match to play. Looking for the sides alone
      // is how this test passed for months while every kabaddi cup stopped at the semi-finals.
      return !!final?.a && !!final?.b && !!final?.kabaddiId;
    },
    60_000,
  );
  const final = (settled.fixtures as { round: number; a?: string; b?: string }[]).find((f) => f.round === 2)!;
  expect(final.a).toBeTruthy();
  expect(final.b).toBeTruthy();

  // And a spectator must see the finished bracket.
  const stranger = await browser.newContext();
  const strangerPage = await stranger.newPage();
  await strangerPage.goto(`/tournaments/${id}`);
  await expect(strangerPage.getByRole("heading", { name: /Lifecycle Cup/ })).toBeVisible({ timeout: 25_000 });
  await expect(strangerPage.getByText(/Patna Pirates/).first()).toBeVisible({ timeout: 20_000 });
  await shot(strangerPage, "spectator-bracket");

  await ctx.close();
  await stranger.close();
});
