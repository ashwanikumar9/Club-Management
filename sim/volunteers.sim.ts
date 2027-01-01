import { expect, test } from "@playwright/test";
import { Person } from "./person";
import * as g from "./games";

const scene = (sport: string, name: string, body: (p: Person) => Promise<void>) =>
  test(`${sport}: ${name}`, async ({ page }) => {
    const p = new Person(page, sport, name);
    await p.play(async () => {
      await p.signIn();
      await body(p);
    });
  });

const VOLUNTEER = "+919000000077";
const ORGANISER = "+919876543210";

/** Reads the scoring link off the organiser's screen, and opens it as somebody else. */
async function joinByLink(p: Person) {
  await expect(p.tid("who-can-score")).toBeVisible();
  await p.tid("who-can-score").locator("summary").click();
  await expect(p.tid("scorer-link")).toBeVisible();
  const link = (await p.text("scorer-link")).trim();
  await p.shot("the scoring link", true);
  await p.become(null);
  await p.page.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await p.check("failing", "Somebody signed out is asked to sign in first", /Sign in from the top right/, () => p.main(), { shot: true });
  await p.become(VOLUNTEER);
  await p.giveName("Meera Das");
  await p.tap("join-scoring");
  await p.page.waitForURL(/\/score/);
  return link;
}

/** The volunteer asks, the organiser's phone never answers, and the match carries on. */
async function takeOver(p: Person, scored: () => Promise<void>, pad: string, total: string) {
  await expect(p.tid("takeover-card")).toBeVisible();
  await p.truth("edge", "Joining does not seize the match: no scoring buttons yet", "0 buttons", (await p.count(pad)) === 0, `${await p.count(pad)} buttons`, true);
  await p.button(/request to take over/i);
  await p.check("edge", "The request counts down", /Scoring passes to you in/, () => p.main(), { shot: true });
  await expect(p.tid(pad).first()).toBeVisible({ timeout: 20_000 });
  await p.truth("edge", "A phone that does not answer loses the match after 15 seconds", "the pad appears", true, "the pad appears");
  await scored();
  await p.check("normal", "The volunteer carries on from the same score", total, () => p.text("score-A"), { shot: true });
  await p.become(ORGANISER);
  await p.check("normal", "The organiser sees who is scoring, by name", /Meera Das is scoring this match/, () => p.main(), { shot: true });
  await p.button(/take over now/i);
  await p.check("normal", "And can take it back at once", "true", async () => String((await p.count(pad)) > 0));
}

scene("Football", "a volunteer takes over from a dead phone", async (p) => {
  await g.newFootball(p, "Mohun", "Salgaocar");
  await g.kickOff(p);
  await g.goal(p, "A");
  await joinByLink(p);
  await takeOver(p, () => g.goal(p, "A"), "record-goal", "2");
});

scene("Kabaddi", "a volunteer takes over from a dead phone", async (p) => {
  await g.newKabaddi(p, "Patna", "Bengal");
  await g.startKabaddi(p);
  await g.raid(p, 2);
  await g.raid(p, 0);
  await joinByLink(p);
  await takeOver(p, () => g.raid(p, 1), "raider-safe", "3");
});

scene("Kho-kho", "a volunteer takes over from a dead phone", async (p) => {
  await g.newKhoKho(p, "Patna", "Ranchi");
  await g.startKhoKho(p);
  await p.tap("out-touch");
  await joinByLink(p);
  await takeOver(p, () => p.tap("out-touch"), "out-touch", "2");
});

scene("Cricket", "a volunteer joins by the link and scores", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi" });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim1");
  await g.runs(p, 1);
  await joinByLink(p);
  await g.runs(p, 2);
  await p.check("normal", "Their runs go on the same score", /^3\/0/, () => p.text("cricket-score"), { shot: true });
});

scene("Athletics", "a volunteer joins by the link and times a race", async (p) => {
  await g.newAthletics(p, "100m", "301 Asha\n302 Bina");
  await joinByLink(p);
  await p.confirm("start-event");
  await g.timeFor(p, "301", "12.4");
  await g.timeFor(p, "302", "12.9");
  await p.check("normal", "Their times make the result", /Asha/, () => p.text("athletics-state"), { shot: true });
});

scene("Football", "an old or wrong scoring link", async (p) => {
  await g.newFootball(p, "Mohun", "Salgaocar");
  const link = await joinByLink(p);
  await p.check("normal", "The right one works", "true", async () => String((await p.count("toss-A")) > 0));
  await p.become(ORGANISER);
  await p.tid("who-can-score").locator("summary").click();
  await expect(p.tid("scorer-link")).toBeVisible();
  await p.button(/^New link$/);
  await expect(p.tid("scorer-link")).not.toHaveText(link);
  await p.page.getByRole("button", { name: "Remove Meera Das" }).click();
  await p.become(VOLUNTEER);
  await p.check("edge", "Somebody removed can no longer score", /do not have scoring access/, () => p.main(), { shot: true });
  await p.page.goto(link.replace(/^https?:\/\/[^/]+/, ""));
  await p.tap("join-scoring");
  await p.check("failing", "The old link is refused, and says what to do", /no longer valid. Ask the organiser/, () => p.main(), { shot: true });
});

test("People: names instead of numbers", async ({ page }) => {
  const p = new Person(page, "People", "names instead of numbers");
  const form = p.tid("profile-form");
  const name = form.getByLabel("Your name");
  const username = form.getByLabel("Username");
  const seen = () => page.locator("body").innerText();
  const arrive = async (who: string) => {
    await page.goto("/");
    await page.getByRole("button", { name: /^sign in$/i }).first().click();
    await page.getByPlaceholder(/mobile number, email or username/i).fill(who);
    await page.getByRole("button", { name: /^sign in$/i }).last().click();
  };
  const save = () => form.getByRole("button", { name: /^save$/i }).click();

  await p.play(async () => {
    await arrive(VOLUNTEER);
    await p.check("normal", "Somebody new is asked their name", /Your name/, seen, { shot: true });
    await name.fill("90000 00077");
    await p.check("failing", "A phone number will not do as a name", /leave out numbers/, () => form.innerText(), { shot: true });
    await name.fill("Asha Verma");
    await p.check("normal", "A username is made from the name", "asha.verma", () => username.inputValue());
    await username.fill("asha");
    await save();
    await p.become(null);

    await arrive(ORGANISER);
    await name.fill("Coach Rao");
    await username.fill("asha");
    await save();
    await p.check("failing", "Somebody else's username is refused", /@asha is taken/, () => form.innerText(), { shot: true });
    await page.keyboard.press("Escape");
    await p.check("edge", "Somebody who closes the question is reminded", "Add name", async () => (await page.getByRole("button", { name: /add your name/i }).innerText()).trim());
    await page.getByRole("button", { name: /add your name/i }).click();
    await name.fill("Coach Rao");
    await save();

    await g.newFootball(p, "Mohun", "Salgaocar");
    await p.tid("who-can-score").locator("summary").click();
    const panel = p.tid("scorers-panel");
    const add = async (who: string) => {
      await panel.getByPlaceholder(/username/i).fill(who);
      await panel.getByRole("button", { name: /^add$/i }).click();
    };
    await add("@asha");
    await p.check("normal", "A scorer added by username is shown by name", /Asha Verma/, () => panel.innerText());
    await add("9000000055");
    await p.check("edge", "Somebody who has not joined yet is added by number, and shown without it", /Invited \(number ending 0055\)/, () => panel.innerText(), { shot: true });
    await add(VOLUNTEER);
    await p.check("failing", "The same person twice, once by username and once by number, is noticed", /Asha Verma already has scoring access/, () => panel.innerText());

    await page.getByRole("button", { name: /^Signed in as/ }).click();
    await page.getByRole("dialog").getByRole("button", { name: /^change$/i }).click();
    await name.fill("Suresh Rao");
    await save();
    await p.check("normal", "A name can be changed later", "Suresh Rao", () => p.text("my-name"), { shot: true });
    await page.keyboard.press("Escape");
    await page.reload();
    await p.tid("who-can-score").locator("summary").click();
    await p.check("normal", "And shows on matches made before the change", /Suresh Rao/, () => panel.innerText());

    await p.become(VOLUNTEER);
    await p.check("normal", "The other person is let in", "true", async () => String((await p.count("toss-A")) > 0));
    await p.tid("who-can-score").locator("summary").click();
    await p.check("edge", "And cannot see whose number was typed for the third", /Added by Suresh Rao/, () => panel.innerText());

    const stored = await page.evaluate(() => localStorage.getItem("cm.football.v1") ?? "");
    await p.truth("edge", "The match as it is stored has no number in it", "none", !/\+\d{8}/.test(stored), /\+\d{8}/.test(stored) ? "a number" : "none");
    await p.become(null);
    const body = await seen();
    await p.truth("edge", "Nor does anything a visitor can see, and no username either", "none", !/\+\d{8}|u_[a-z0-9]{12}|@asha/.test(body), body.match(/\+\d{8,}|u_[a-z0-9]{12}|@asha/)?.[0] ?? "none", true);
  });
});
