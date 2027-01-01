import { expect, test, type Page } from "@playwright/test";
import { createMatch, nothingPrivate, shotter, signIn, signOut, startPlay } from "./helpers";

const shot = shotter("names");
const RIYA = "+919876543210";
const ARJUN = "arjun.mehta@example.com";
const MEERA = "+919000000055";

const form = (page: Page) => page.getByTestId("profile-form");
const nameField = (page: Page) => form(page).getByLabel("Your name");
const usernameField = (page: Page) => form(page).getByLabel("Username");
const save = (page: Page) => form(page).getByRole("button", { name: /^save$/i });

/** Signs in by number and stops at the question about a name. */
async function arrive(page: Page, identity: string) {
  await page.getByRole("button", { name: /^sign in$/i }).first().click();
  await page.getByPlaceholder(/mobile number, email or username/i).fill(identity);
  await page.getByRole("button", { name: /^sign in$/i }).last().click();
  await expect(form(page)).toBeVisible();
}

async function arriveAs(page: Page, identity: string, name: string, username?: string) {
  await arrive(page, identity);
  await nameField(page).fill(name);
  if (username) await usernameField(page).fill(username);
  await save(page).click();
  await expect(page.getByRole("button", { name: `Signed in as ${name}` })).toBeVisible();
}

test("somebody new gives their name, and the username follows it", async ({ page }) => {
  await page.goto("/");
  await arrive(page, RIYA);
  await expect(nameField(page)).toHaveValue(""); // Nothing made from their number is suggested.
  await expect(save(page)).toBeDisabled();
  await shot(page, "ask");

  for (const [typed, why] of [["98765 43210", /leave out numbers/], ["riya@example.com", /emails/], ["Umpire", /your own name/], ["Riya <3", /symbols/]] as const) {
    await nameField(page).fill(typed);
    await expect(form(page)).toContainText(why);
    await expect(save(page)).toBeDisabled();
  }
  await shot(page, "refused");
  await nameField(page).fill("Riya Sharma");
  await expect(usernameField(page)).toHaveValue("riya.sharma");
  await usernameField(page).fill("riya9876543210");
  await expect(form(page)).toContainText(/phone number/);
  await expect(save(page)).toBeDisabled();
  await usernameField(page).fill("riya.s");
  await shot(page, "filled");
  await save(page).click();
  await expect(page.getByRole("button", { name: "Signed in as Riya Sharma" })).toBeVisible();

  // Their own number and username are there for them to check.
  await page.getByRole("button", { name: /^signed in as/i }).click();
  await expect(page.getByTestId("my-name")).toHaveText("Riya Sharma");
  await expect(page.getByTestId("my-username")).toHaveText("@riya.s");
  await expect(page.getByText(RIYA)).toBeVisible();
  await expect(page.getByText(/only you can see it/i)).toBeVisible();
  await shot(page, "account");
});

test("leaving without a name keeps asking, and says so on what they run", async ({ page }) => {
  await page.goto("/");
  await arrive(page, RIYA);
  await page.getByRole("button", { name: "Close" }).click();
  await expect(form(page)).toBeHidden();
  const add = page.getByRole("button", { name: /add your name/i });
  await expect(add).toBeVisible();
  await createMatch(page);
  await expect(page.getByTestId("scorers-panel")).toContainText("Someone (no name yet)");
  await shot(page, "no-name");
  await add.click();
  await nameField(page).fill("Riya Sharma");
  await save(page).click();
  await expect(page.getByTestId("scorers-panel")).toContainText("Riya Sharma");
});

test("two people can share a name, and never a username", async ({ page }) => {
  await page.goto("/");
  await arriveAs(page, RIYA, "Riya Sharma");
  await signOut(page);
  // Nobody chose the username, so the next free one will do.
  await arriveAs(page, ARJUN, "Riya Sharma");
  await page.getByRole("button", { name: /^signed in as/i }).click();
  await expect(page.getByTestId("my-username")).toHaveText("@riya.sharma2");
  // One that was typed is a choice, and is refused.
  await page.getByRole("button", { name: /^change$/i }).click();
  await usernameField(page).fill("riya.sharma");
  await save(page).click();
  await expect(page.getByText("@riya.sharma is taken. Try another.")).toBeVisible();
  await page.keyboard.press("Escape");

  // Whoever added them both can still tell which is which.
  await signOut(page);
  await arriveAs(page, MEERA, "Meera Das");
  await createMatch(page);
  const panel = page.getByTestId("scorers-panel");
  for (const who of ["@riya.sharma", "@riya.sharma2"]) {
    await panel.getByPlaceholder(/username/i).fill(who);
    await panel.getByRole("button", { name: /^add$/i }).click();
  }
  await expect(panel.getByText("Added by you · @riya.sharma", { exact: true })).toBeVisible();
  await expect(panel.getByText("Added by you · @riya.sharma2", { exact: true })).toBeVisible();
  await shot(page, "same-name");
});

test("a match shows names to everybody, and a number or username to nobody", async ({ page }) => {
  await page.goto("/");
  await arriveAs(page, ARJUN, "Arjun Mehta", "arjun");
  await signOut(page);
  await arriveAs(page, RIYA, "Riya Sharma", "riya");

  const id = await createMatch(page);
  await startPlay(page);
  const panel = page.getByTestId("scorers-panel");
  const add = async (who: string) => {
    await panel.getByPlaceholder(/username/i).fill(who);
    await panel.getByRole("button", { name: /^add$/i }).click();
  };

  // By username somebody who is here already, by number somebody who is not.
  await add("@arjun");
  await expect(panel).toContainText("Arjun Mehta");
  await expect(panel).not.toContainText("@arjun");
  await add(MEERA);
  await expect(panel).toContainText("Invited (number ending 0055)");
  await add(ARJUN);
  await expect(panel).toContainText("Arjun Mehta already has scoring access.");
  await shot(page, "scorers");
  await nothingPrivate(page);

  await page.getByRole("button", { name: "Remove Arjun Mehta" }).click();
  await expect(panel.getByRole("button", { name: "Remove Arjun Mehta" })).toHaveCount(0);

  // The change log is written with ids, and read with names. It is open to anybody once the match is over.
  await page.evaluate((mid) => {
    const all = JSON.parse(localStorage.getItem("cm.matches.v2")!);
    all[mid].status = "closed";
    localStorage.setItem("cm.matches.v2", JSON.stringify(all));
  }, id);
  await page.goto(`/matches/${id}/edit`);
  await expect(page.getByText("You gave scoring access to Arjun Mehta")).toBeVisible();
  await expect(page.getByText("You removed scoring access for Arjun Mehta")).toBeVisible();
  await shot(page, "change-log");
  await nothingPrivate(page);

  await signOut(page);
  await page.goto(`/matches/${id}/edit`);
  await expect(page.getByText("Only the organiser, Riya Sharma, can edit a closed match.")).toBeVisible();
  expect(await page.locator("body").innerText()).not.toMatch(/@riya|@arjun/);
  await nothingPrivate(page);
  await shot(page, "visitor");

  // What is stored in the match is neither a number nor a name.
  const stored = await page.evaluate(() => localStorage.getItem("cm.matches.v2")!);
  expect(stored).not.toMatch(/\+\d{8,}|@example|Riya Sharma|Arjun Mehta/);
  expect(stored).toMatch(/"organiser":"u_[a-z0-9]{12}"/);
});

test("a corrected name shows on old matches", async ({ page }) => {
  await page.goto("/");
  await arriveAs(page, RIYA, "Riya Sharam");
  const id = await createMatch(page);
  await page.goto("/");
  await page.getByRole("button", { name: /^signed in as/i }).click();
  await page.getByRole("button", { name: /^change$/i }).click();
  await expect(nameField(page)).toHaveValue("Riya Sharam");
  await nameField(page).fill("Riya Sharma");
  await expect(usernameField(page)).toHaveValue("riya.sharam"); // People may have it written down, so it stays.
  await save(page).click();
  await expect(page.getByTestId("my-name")).toHaveText("Riya Sharma");
  await page.goto(`/matches/${id}/score`);
  await expect(page.getByTestId("scorers-panel")).toContainText("Riya Sharma");
});

test("a year of birth is kept off the public card", async ({ page }) => {
  await page.goto("/");
  await signIn(page, RIYA);
  await page.goto("/players/new");
  await page.getByPlaceholder("e.g. Riya Sharma").fill("Riya Sharma");
  await page.getByRole("button", { name: /create/i }).last().click();
  await page.waitForURL(/\/players\/(?!new)/);
  await page.getByRole("button", { name: /edit my profile/i }).click();
  await page.getByLabel("Year of birth").fill(String(new Date().getFullYear() - 12));
  await page.getByRole("button", { name: /^save/i }).click();
  await expect(page.getByText(/Age 12/)).toBeVisible();
  await shot(page, "own-card");

  const url = page.url();
  expect(await page.evaluate(() => localStorage.getItem("cm.players.v1"))).not.toMatch(/birth|hint|\+91/i);
  await signOut(page);
  await page.goto(url);
  await expect(page.getByText("Riya Sharma").first()).toBeVisible();
  await nothingPrivate(page);
});
