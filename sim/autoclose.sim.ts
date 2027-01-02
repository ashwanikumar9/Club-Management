import { test } from "@playwright/test";
import { Person } from "./person";
import * as g from "./games";

/**
 * Every sport played to the end, and then the phone goes back in a pocket: nobody presses Close.
 *
 * The browser's own clock is moved on, so the hour passes at once. Nothing else is different from a real match.
 */
const walkOff = (sport: string, over: RegExp, result: RegExp, body: (p: Person, minutes: (n: number) => Promise<void>) => Promise<void>) =>
  test(`${sport}: played to the end and never closed`, async ({ page }) => {
    const p = new Person(page, sport, "played to the end and never closed");
    await page.clock.install();
    const minutes = (n: number) => page.clock.fastForward(n * 60_000);
    await p.play(async () => {
      await p.signIn();
      await body(p, minutes);
      const path = new URL(page.url()).pathname.replace(/\/score$/, "");
      await page.goto("/");
      const card = page.locator(`a[href^="${path}"]`).first();
      await p.check("normal", "Once play is over the front page stops calling it live", over, () => card.innerText(), { shot: true });
      await page.goto(path);
      await p.check("normal", "And so does the match's own page", over, () => p.main());
      await minutes(61);
      await p.check("normal", "An hour later it has closed by itself", "1", () => p.count("closed-itself").then(String), { shot: true });
      await p.check("normal", "With the right result", result, () => p.main());
      await page.goto("/");
      await p.check("normal", "Nothing is left under Live now", "0", () => p.count("live-now").then(String), { shot: true });
      await page.goto(`${path}/score`);
      await p.check("failing", "No points can be added to it", "0", async () =>
        String((await p.count("raider-safe")) + (await p.count("record-goal")) + (await p.count("scoring-pad")) + (await p.count("out-touch")) + (await p.count("save-time"))));
      await p.check("edge", "The scorer can still carry on, if it was not over", /Open the match again|Open the event again|Carry on scoring/i, () => p.main());
    });
  });

walkOff("Badminton", /Finished/, /Asha/, async (p) => {
  await g.newRally(p, "Badminton", "Asha", "Bina");
  await g.startRally(p, "Asha");
  await g.playSet(p, "Asha", "Bina", 21, 3);
  await g.playSet(p, "Asha", "Bina", 21, 5);
});
walkOff("Kabaddi", /Finished/, /Patna/, async (p, minutes) => {
  await g.newKabaddi(p, "Patna", "Bengal");
  await g.startKabaddi(p);
  await g.raid(p, 2, { raider: /Raja1,/ });
  await p.confirm("next-half");
  await p.tap("kabaddi-clock");
  await minutes(21);
});
walkOff("Kho-kho", /Finished/, /Pune/, async (p, minutes) => {
  await g.newKhoKho(p, "Pune", "Nagpur");
  await g.startKhoKho(p);
  await p.tap("out-touch");
  for (let t = 0; t < 3; t++) await p.confirm("end-turn");
  await p.tap("khokho-clock");
  await minutes(10);
});
walkOff("Football", /Finished/, /Mohun/, async (p) => {
  await g.newFootball(p, "Mohun", "Salgaocar");
  await g.kickOff(p);
  for (let i = 0; i < 4; i++) await p.confirm("end-period");
  for (let i = 0; i < 3; i++) {
    await p.tap("side-A");
    await p.tap("pen-scored");
    await p.tap("side-B");
    await p.tap("pen-missed");
  }
});
walkOff("Cricket", /Finished/, /Ranchi win by 10 wickets/, async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", preset: "t10", rules: { oversPerInnings: 1, maxOversPerBowler: 1, powerplayOvers: 0 } });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await g.balls(p, [1, 0, 0, 0, 0, 0], "Bhim", "Ajay");
  await p.confirm("start-second-innings");
  await g.openers(p, "Bhim", "Ajay");
  await g.runs(p, 4);
});
walkOff("Athletics", /Finished|Result/, /Asha/, async (p) => {
  await g.newAthletics(p, "100m", "101 Asha\n102 Bina");
  await p.confirm("start-event");
  await g.timeFor(p, "101", "12.34");
  await g.timeFor(p, "102", "12.94");
});
