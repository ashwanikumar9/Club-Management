import { expect, test } from "@playwright/test";
import { SCORER_A, confirmTap, shotter, signInForReal, waitForRow } from "./helpers";

const shot = shotter("remote-athletics");

/**
 * Athletics against the real database.
 *
 * Same first question as every new collection: does Postgres accept it? Beyond that, athletics is
 * the only document here that is not a match, so this also checks the parts that have no equivalent
 * anywhere else — a field of athletes rather than two sides, and a mark log rather than an event
 * log — survive being written and read back.
 */
const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;

test("create, score and re-read a track event", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  const name = unique("100 m");
  await page.goto("/athletics/new");
  await page.getByTestId("event-100m").click({ force: true });
  await page.getByTestId("event-name").fill(name);
  await page.getByTestId("field-list").fill("101 Asha 9000000081\n102 Bina 9000000082\n103 Chitra");
  await page.getByTestId("create-athletics").click();
  await page.waitForURL(/\/athletics\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/athletics/")[1].split("/")[0];

  const created = await waitForRow(page, "athletics", id, (d) => d.sport === "athletics");
  expect((created.athletes as unknown[]).length).toBe(3);
  expect((created.rules as { windLegal: boolean }).windLegal).toBe(true);

  await confirmTap(page, "start-event");
  await expect(page.getByTestId("athletics-status")).toContainText("Live");

  // A wind reading belongs to the race, not the athlete.
  await page.getByTestId("wind-input").fill("1.2");
  await page.getByTestId("wind-input").blur();
  await page.waitForTimeout(300);

  const time = async (bib: string, value: string) => {
    await page.getByTestId(`pick-${bib}`).click({ force: true });
    await page.getByTestId("time-input").fill(value);
    await page.getByTestId("save-time").click({ force: true });
    await page.waitForTimeout(250);
  };
  await time("101", "12.34");
  await time("102", "11.98");
  await page.getByTestId("pick-103").click({ force: true });
  await page.getByTestId("status-dnf").click({ force: true });
  await page.waitForTimeout(250);
  await shot(page, "scored");

  // Three marks in the database, with the wind on the round.
  const scored = await waitForRow(page, "athletics", id, (d) => (d.marks as unknown[]).length === 3);
  const rounds = scored.rounds as { wind?: number }[];
  expect(rounds[0].wind).toBe(1.2);
  const marks = scored.marks as { kind: string; ms: number | null; status: string }[];
  expect(marks.filter((m) => m.kind === "time")).toHaveLength(2);
  expect(marks.find((m) => m.status === "dnf")).toBeTruthy();

  // Re-read: the ranking is worked out again from the marks, not stored.
  await page.goto(`/athletics/${id}`);
  const rows = page.getByTestId("result-table").locator("tbody tr");
  await expect(rows.nth(0)).toContainText("Bina");
  await expect(rows.nth(0)).toContainText("11.98");
  await expect(page.getByTestId("placing-103")).toContainText("DNF");
  await shot(page, "reread");
});

test("a high jump keeps every attempt through the database", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  await page.goto("/athletics/new");
  await page.getByTestId("event-high_jump").click({ force: true });
  await page.getByTestId("event-name").fill(unique("High jump"));
  await page.getByTestId("heights").fill("150 155");
  await page.getByTestId("field-list").fill("101 Asha\n102 Bina");
  await page.getByTestId("create-athletics").click();
  await page.waitForURL(/\/athletics\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/athletics/")[1].split("/")[0];

  await confirmTap(page, "start-event");
  // Bina fails once then clears; Asha clears first time. The countback has to separate them.
  await page.getByTestId("height-102-fail").click({ force: true });
  await page.waitForTimeout(250);
  await page.getByTestId("height-101-clear").click({ force: true });
  await page.waitForTimeout(250);
  await page.getByTestId("height-102-clear").click({ force: true });
  await page.waitForTimeout(250);

  // Every attempt is stored, not just the best height — the countback depends on it.
  const stored = await waitForRow(page, "athletics", id, (d) => (d.marks as unknown[]).length === 3);
  const marks = stored.marks as { kind: string; heightCm: number; result: string }[];
  expect(marks.filter((m) => m.result === "fail")).toHaveLength(1);
  expect(marks.filter((m) => m.result === "clear")).toHaveLength(2);

  await page.goto(`/athletics/${id}`);
  const rows = page.getByTestId("result-table").locator("tbody tr");
  await expect(rows.nth(0)).toContainText("Asha");
  await expect(page.getByTestId("height-102-150")).toContainText("XO");
  await shot(page, "countback");
});
