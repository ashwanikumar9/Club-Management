/**
 * What a first-time organiser can set up.
 *
 * Two gaps these were written for: picking kabaddi, kho-kho or football on the tournament wizard
 * showed a "Start from a template" heading with nothing under it, and a sports meet could only
 * hold the three rally sports — so a school meet with kabaddi in it could not be built at all.
 */
import { expect, test, type Page } from "@playwright/test";
import { signIn } from "./helpers";

const templates = (page: Page) => page.locator('[data-testid="template-list"] button, button[data-template]');

test("every sport offers tournament templates", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  for (const sport of ["Kabaddi", "Kho-kho", "Football"]) {
    await page.goto("/tournaments/new");
    await page.getByRole("button", { name: new RegExp(`^${sport}$`, "i") }).first().click({ force: true });
    const text = await page.locator("main").innerText();
    // Not an empty heading: at least the one-day event and a knockout.
    expect(text, `${sport} templates`).toMatch(/One-day team event/);
    expect(text, `${sport} templates`).toMatch(/Official knockout/);
  }
});

test("a sports meet can hold every sport, and its events become real tournaments", async ({ page }) => {
  await page.goto("/");
  await signIn(page);
  await page.goto("/meets/new");
  await page.getByPlaceholder(/Sports Meet/i).first().fill("District Winter Meet");
  await page.getByRole("button", { name: /^Next/ }).first().click({ force: true });

  // All six, with the team sports offering their single format.
  for (const id of ["meet-badminton-singles", "meet-table_tennis-team", "meet-volleyball-team"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }
  for (const id of ["meet-kabaddi-team", "meet-kho_kho-team", "meet-football-team"]) {
    await expect(page.getByTestId(id)).toBeVisible();
  }

  await page.getByTestId("meet-badminton-singles").click({ force: true });
  await page.getByTestId("meet-kabaddi-team").click({ force: true });
  await page.getByTestId("meet-football-team").click({ force: true });

  // Walk forward until the last step offers the create button, rather than assuming a step count.
  const create = page.getByRole("button", { name: /Create sports meet/i });
  for (let i = 0; i < 4 && (await create.count()) === 0; i++) {
    await page.getByRole("button", { name: /^Next/ }).last().click({ force: true });
    await page.waitForTimeout(350);
  }
  await create.first().click({ force: true });
  await page.waitForURL(/\/meets\/[^/]+$/, { timeout: 20000 });
  await expect(page.getByText(/District Winter Meet/)).toBeVisible();
  await page.waitForTimeout(500);

  const meet = await page.locator("main").innerText();
  expect(meet).toContain("Kabaddi");
  expect(meet).toContain("Football");

  // The kabaddi event is a kabaddi tournament, with kabaddi rules — not a badminton one wearing a label.
  await page.getByText(/Kabaddi/).first().click({ force: true });
  await page.waitForURL(/\/tournaments\//, { timeout: 15000 });
  await expect(page.locator("main")).toContainText(/7 a side/);
  await expect(page.locator("main")).toContainText(/super tackle/);
});
