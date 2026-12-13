import { expect, test } from "@playwright/test";
import { SCORER_A, signInForReal, waitForRow } from "./helpers";

/**
 * The export endpoints, against real stored matches.
 *
 * Exports are the one place the app hands data to someone else's spreadsheet, so two things matter:
 * that closed matches actually come out, and that nobody's mobile number comes out with them.
 */
test("exports return closed matches and leak no contacts", async ({ page }) => {
  await signInForReal(page, SCORER_A);

  // A closed kabaddi match with a squad, so there is a contact in the source data to leak.
  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Export XI");
  await page.getByPlaceholder(/Other team/).fill("CSV United");
  await page.getByTestId("squad-a").fill("7 Pardeep 9000000071");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 30_000 });
  const id = page.url().split("/kabaddi/")[1].split("/")[0];
  await page.getByTestId("toss-A").click({ force: true });
  await expect(page.getByTestId("start-kabaddi")).toBeEnabled();
  await page.getByTestId("start-kabaddi").click({ force: true });
  await page.getByTestId("touches-2").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await page.getByRole("button", { name: /close match/i }).click({ force: true });
  await waitForRow(page, "kabaddi", id, (d) => d.status === "closed");

  const json = await page.request.get("/api/export/matches");
  expect(json.ok()).toBe(true);
  const body = await json.text();
  expect(body).toContain("Export XI");
  expect(body).not.toContain("9000000071");
  expect(body).not.toContain("+919000000071");

  const csv = await page.request.get("/api/export/matches?format=csv");
  expect(csv.ok()).toBe(true);
  const csvBody = await csv.text();
  expect(csvBody).toContain("Export XI");
  expect(csvBody).not.toContain("9000000071");
  // A CSV is opened in a spreadsheet, where a leading = or + is run as a formula.
  for (const line of csvBody.split("\n")) {
    for (const cell of line.split(",")) {
      expect(cell.replace(/^"/, "").startsWith("=")).toBe(false);
    }
  }

  const points = await page.request.get("/api/export/points");
  expect(points.ok()).toBe(true);
  expect(await points.text()).not.toContain("9000000071");
});
