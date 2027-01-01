import { expect, test, type Page } from "@playwright/test";
import { createMatch, nothingPrivate, shotter, signIn, signOut, startPlay } from "./helpers";

const shot = shotter("usernames");
const RIYA = "+919876543210";
const ARJUN = "arjun.mehta@example.com";
const MEERA = "+919000000055";

/** Signs in by number and stops at the question about a username. */
async function arrive(page: Page, identity: string) {
  await page.getByRole("button", { name: /^sign in$/i }).first().click();
  await page.getByPlaceholder(/mobile number, email or username/i).fill(identity);
  await page.getByRole("button", { name: /^sign in$/i }).last().click();
  await expect(page.getByTestId("username-form")).toBeVisible();
}

const choose = async (page: Page, name: string) => {
  await page.getByTestId("username-form").getByRole("textbox").fill(name);
  await page.getByTestId("username-form").getByRole("button", { name: /^save$/i }).click();
};

test("somebody new chooses a username, and is told what will not do", async ({ page }) => {
  await page.goto("/");
  await arrive(page, RIYA);
  await shot(page, "choose");

  const field = page.getByRole("textbox", { name: /choose a username/i });
  const save = page.getByTestId("username-form").getByRole("button", { name: /^save$/i });
  await expect(field).toHaveValue(""); // Nothing made from their number is suggested.
  for (const [typed, why] of [["9876543210", /one letter/], ["riya9876543210", /phone number/], ["umpire", /reserved/], ["riya!", /3 to 20/]] as const) {
    await field.fill(typed);
    await expect(page.getByTestId("username-form")).toContainText(why);
    await expect(save).toBeDisabled();
  }
  await shot(page, "refused");
  await choose(page, "Riya.Sharma");
  await expect(page.getByRole("button", { name: "Signed in as @riya.sharma" })).toBeVisible();

  // Their own number is there for them to check, and says who can see it.
  await page.getByRole("button", { name: /^signed in as/i }).click();
  await expect(page.getByTestId("my-username")).toHaveText("@riya.sharma");
  await expect(page.getByText(RIYA)).toBeVisible();
  await expect(page.getByText(/only you can see it/i)).toBeVisible();
  await shot(page, "account");
});

test("a taken username is refused", async ({ page }) => {
  await page.goto("/");
  await arrive(page, RIYA);
  await choose(page, "riya");
  await signOut(page);
  await arrive(page, ARJUN);
  await choose(page, "riya");
  await expect(page.getByText("@riya is taken. Try another.")).toBeVisible();
  await choose(page, "arjun");
  await expect(page.getByRole("button", { name: "Signed in as @arjun" })).toBeVisible();
});

test("a match shows usernames to everybody and a number to nobody", async ({ page }) => {
  await page.goto("/");
  await arrive(page, ARJUN);
  await choose(page, "arjun");
  await signOut(page);
  await arrive(page, RIYA);
  await choose(page, "riya");

  const id = await createMatch(page);
  await startPlay(page);
  const panel = page.getByTestId("scorers-panel");
  const add = async (who: string) => {
    await panel.getByPlaceholder(/username/i).fill(who);
    await panel.getByRole("button", { name: /^add$/i }).click();
  };

  // By email somebody who is here already, by number somebody who is not.
  await add(ARJUN);
  await expect(panel).toContainText("@arjun");
  await add(MEERA);
  await expect(panel).toContainText("Invited (number ending 0055)");
  await add("@arjun");
  await expect(panel).toContainText("@arjun already has scoring access.");
  await shot(page, "scorers");
  await nothingPrivate(page);

  await page.getByRole("button", { name: "Remove @arjun" }).click();
  await expect(panel.getByRole("button", { name: "Remove @arjun" })).toHaveCount(0);

  // The change log is written with ids, and read with names. It is open to anybody once the match is over.
  await page.evaluate((mid) => {
    const all = JSON.parse(localStorage.getItem("cm.matches.v2")!);
    all[mid].status = "closed";
    localStorage.setItem("cm.matches.v2", JSON.stringify(all));
  }, id);
  await page.goto(`/matches/${id}/edit`);
  await expect(page.getByText("You gave scoring access to @arjun")).toBeVisible();
  await expect(page.getByText("You removed scoring access for @arjun")).toBeVisible();
  await shot(page, "change-log");
  await nothingPrivate(page);

  await signOut(page);
  await page.goto(`/matches/${id}/edit`);
  await expect(page.getByText("Only the organiser, @riya, can edit a closed match.")).toBeVisible();
  await nothingPrivate(page);
  await shot(page, "visitor");

  // What is stored in the match is not a number either.
  const stored = await page.evaluate(() => localStorage.getItem("cm.matches.v2")!);
  expect(stored).not.toMatch(/\+\d{8,}|@example/);
  expect(stored).toMatch(/"organiser":"u_[a-z0-9]{12}"/);
});

test("a new username shows on old matches", async ({ page }) => {
  await page.goto("/");
  await arrive(page, RIYA);
  await choose(page, "riya");
  const id = await createMatch(page);
  await page.goto("/");
  await page.getByRole("button", { name: /^signed in as/i }).click();
  await page.getByRole("button", { name: /^change$/i }).click();
  await expect(page.getByRole("textbox", { name: /change your username/i })).toHaveValue("riya");
  await choose(page, "riya.s");
  await expect(page.getByTestId("my-username")).toHaveText("@riya.s");
  await page.goto(`/matches/${id}/score`);
  await expect(page.getByTestId("scorers-panel")).toContainText("@riya.s");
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

  // Their name is public already, so that is what is suggested when they come to choose.
  await page.goto("/");
  await arrive(page, RIYA);
  await expect(page.getByRole("textbox", { name: /choose a username/i })).toHaveValue("riya.sharma");
});
