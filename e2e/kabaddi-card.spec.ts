import { expect, test } from "@playwright/test";
import { confirmTap, shotter, signIn } from "./helpers";

const shot = shotter("kabaddi-card");

/**
 * The kabaddi panel on a player card.
 *
 * A card only credits a player when the scorer named them, so the test plays a real match with
 * squads and named raiders, then opens the card the match created.
 */
test("a player's kabaddi career appears on their card", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");
  // Mobile numbers link each player to a card, which is what the panel reads from.
  await page.getByTestId("squad-a").fill("7 Pardeep 9000000071");
  await page.getByTestId("squad-b").fill("9 Maninder 9000000092");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });

  await page.getByTestId("toss-A").click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });

  const raid = async (who: string, touches: number) => {
    await page.getByTestId("raider-picker").getByRole("button", { name: new RegExp(who) }).click({ force: true });
    await page.getByTestId(`touches-${touches}`).click({ force: true });
    await page.getByTestId("raider-safe").click({ force: true });
    await page.waitForTimeout(100);
  };

  // Ten raid points for Pardeep, with Bengal touching back so the mat never empties.
  for (let i = 0; i < 10; i += 1) {
    await raid("Pardeep", 1);
    await raid("Maninder", 1);
  }
  await page.getByTestId("tab-scorecard").click();
  await expect(page.getByTestId("badge-super-10")).toHaveCount(2);

  await confirmTap(page, "close-kabaddi");
  await page.waitForTimeout(500);
  await shot(page, "match-closed");

  // Kabaddi matches create player cards from the squad, so Pardeep is findable.
  await page.goto("/search");
  await page.getByTestId("search-input").fill("Pardeep");
  await page.getByRole("button", { name: /^Players$/ }).click();
  await page.getByTestId("search-results").locator("a").first().click();
  await page.waitForURL(/\/players\/.+/, { timeout: 15000 });

  const panel = page.getByTestId("kabaddi-career");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Raiding");
  await expect(panel).toContainText("Defending");
  await expect(panel).toContainText("Super 10s");

  // The header summary and the record table must agree: the header used to read the rally-only
  // stats and said "0 played" while the table below it counted the kabaddi match.
  const header = page.locator("text=PLAYED").locator("..");
  await expect(header).not.toContainText("0");

  // A tie is a draw, not a defeat. Both raiders took ten points, so this match was level.
  const table = page.getByTestId("record-level");
  await expect(table).toContainText("D");
  await shot(page, "card");
});
