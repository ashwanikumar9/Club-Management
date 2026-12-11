import { expect, test } from "@playwright/test";
import { shotter, signIn } from "./helpers";

const shot = shotter("kabaddi-clock");

/**
 * The match clock and editable rules.
 *
 * Both are scorer-facing controls used under pressure, so the test drives them the way a scorer
 * would: set the half length before the match, then tap the number itself to stop and start it.
 */
test("the clock runs, pauses on a tap, and follows the rules it was given", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Patna Pirates");
  await page.getByPlaceholder(/Other team/).fill("Bengal Warriors");

  // A 5-minute half, set before the match: the point of editable rules.
  await page.getByTestId("kabaddi-rules-toggle").click({ force: true });
  await page.getByTestId("rule-halfMinutes").fill("5");
  await expect(page.getByTestId("kabaddi-rules-summary")).toContainText("5 min");
  await expect(page.getByTestId("kabaddi-rules-summary")).toContainText("custom");
  await shot(page, "rules-edited");

  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });

  const clock = page.getByTestId("kabaddi-clock");
  // Before the match starts the clock is parked at the full half, not counting.
  await expect(clock).toHaveText("5:00");
  await expect(clock).toHaveAttribute("data-running", "no");

  await page.getByRole("button", { name: /Patna Pirates/ }).first().click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });

  // The clock starts with the match rather than needing a second button.
  await expect(clock).toHaveAttribute("data-running", "yes");
  await expect(clock).not.toHaveText("5:00", { timeout: 4000 });
  await shot(page, "running");

  // Tapping the number itself pauses it.
  await clock.click({ force: true });
  await expect(clock).toHaveAttribute("data-running", "no");
  const paused = await clock.textContent();
  await page.waitForTimeout(1500);
  await expect(clock).toHaveText(paused!);
  await shot(page, "paused");

  // And the time survives a reload, because it is worked out from stamps rather than held in state.
  await page.reload();
  await expect(page.getByTestId("kabaddi-clock")).toHaveText(paused!);

  // Tapping again restarts it.
  await page.getByTestId("kabaddi-clock").click({ force: true });
  await expect(page.getByTestId("kabaddi-clock")).toHaveAttribute("data-running", "yes");
});

test("a scorer can change the rules mid-match", async ({ page }) => {
  await page.goto("/");
  await signIn(page);

  await page.goto("/kabaddi/new");
  await page.getByPlaceholder(/Raiding team/).fill("Jaipur");
  await page.getByPlaceholder(/Other team/).fill("Dabang");
  await page.getByTestId("create-kabaddi").click();
  await page.waitForURL(/\/kabaddi\/.+\/score/, { timeout: 15000 });

  await page.getByRole("button", { name: /Jaipur/ }).first().click({ force: true });
  await page.getByTestId("start-kabaddi").click({ force: true });

  // Score first, so the test proves a rules change does not disturb the match already recorded.
  await page.getByTestId("touches-2").click({ force: true });
  await page.getByTestId("raider-safe").click({ force: true });
  await expect(page.getByTestId("score-A")).toHaveText("2");

  await page.getByTestId("open-rules").click({ force: true });
  // Scoped to the scorer's own panel: during the client-side transition the create form is briefly
  // still mounted, and it carries an editor of its own.
  const rules = page.getByTestId("scorer-rules");
  await rules.getByTestId("kabaddi-rules-toggle").click({ force: true });
  await rules.getByTestId("rule-playersPerSide").fill("5");
  await page.getByTestId("close-rules").click({ force: true });

  await expect(page.getByTestId("score-A")).toHaveText("2");
  await expect(page.getByText(/5 a side/)).toBeVisible();
  await shot(page, "rules-changed-mid-match");
});
