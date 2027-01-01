import { expect, test } from "@playwright/test";
import { Person } from "./person";
import * as g from "./games";

/** Whole tournaments, sport by sport, and one meet with all eight sports in it. */

type Sport = "Badminton" | "Table tennis" | "Volleyball" | "Kabaddi" | "Kho-kho" | "Football" | "Cricket";
const ROUTE: Record<Sport, string> = { Badminton: "matches", "Table tennis": "matches", Volleyball: "matches", Kabaddi: "kabaddi", "Kho-kho": "khokho", Football: "football", Cricket: "cricket" };
const TEAMS = ["Patna", "Ranchi", "Gaya", "Kolkata"];
const PEOPLE = ["Asha", "Bina", "Chitra", "Devi"];

const scene = (sport: string, name: string, body: (p: Person) => Promise<void>) =>
  test(`${sport}: ${name}`, async ({ page }) => {
    const p = new Person(page, sport, name);
    await p.play(async () => {
      await p.signIn();
      await body(p);
    });
  });

export async function createTournament(p: Person, sport: Sport, structure: "League" | "Knockout" | "Groups → Knockout", name: string, o: { third?: boolean; rules?: () => Promise<void> } = {}) {
  await p.page.goto("/tournaments/new");
  await p.page.getByRole("button", { name: new RegExp(sport, "i") }).first().click();
  await p.button(/^next$/i);
  await p.page.getByPlaceholder(/Inter-College Sports Meet/).fill(name);
  await p.button(/^next$/i);
  await p.page.getByRole("button", { name: structure, exact: true }).click();
  if (o.third) await p.page.getByLabel(/Third-place match/).check();
  await p.button(/^next$/i);
  await o.rules?.();
  await p.button(/create tournament/i);
  await p.page.waitForURL(/\/tournaments\/(?!new)[^/]+$/);
  return p.page.url();
}

const shortCricket = async (p: Person) => {
  await p.tid("rule-oversPerInnings").fill("1");
  await p.tid("rule-maxOversPerBowler").fill("1");
  await p.tid("rule-powerplayOvers").fill("0");
};

const isSingles = (s: Sport) => s === "Badminton" || s === "Table tennis";

export async function addEntries(p: Person, sport: Sport, n = 4) {
  await p.page.getByText("Paste a list").click();
  const lines = Array.from({ length: n }, (_, i) =>
    isSingles(sport) ? `${PEOPLE[i]} 90000 0010${i}` : `${TEAMS[i]}: #1 ${TEAMS[i]}1 90001 0${i}001, #2 ${TEAMS[i]}2 90001 0${i}002, #3 ${TEAMS[i]}3 90001 0${i}003`,
  );
  await p.page.getByLabel("Entries list").fill(lines.join("\n"));
  await p.button(/^add all$/i);
  await expect(p.page.getByRole("button", { name: new RegExp(`Entries \\(${n}\\)`) })).toBeVisible();
}

/** The first-named side wins, playing as little as the sport allows. */
export async function playOut(p: Person, sport: Sport, url: string, result: "A" | "B" | "draw" = "A") {
  await p.page.goto(`${url}/score`);
  const W = result === "B" ? "B" : "A";
  if (ROUTE[sport] === "matches") {
    const toss = p.page.locator("section", { hasText: "Who won the toss?" });
    await expect(toss).toBeVisible();
    const sides = await toss.locator("button[aria-pressed]").allInnerTexts();
    await g.startRally(p, sides[0]);
    const to = sport === "Badminton" ? 21 : sport === "Volleyball" ? 25 : 11;
    const sets = sport === "Badminton" ? 2 : 3;
    for (let s = 0; s < sets; s++) await g.playSet(p, sides[0], sides[1], W === "A" ? to : 0, W === "A" ? 0 : to);
    await g.closeRally(p);
    await expect(p.page.getByText(/Final/).first()).toBeVisible();
  } else if (sport === "Kabaddi") {
    await g.startKabaddi(p, W);
    await g.raid(p, 2);
    if (result === "draw") await g.raid(p, 2);
    await p.confirm("close-kabaddi");
  } else if (sport === "Kho-kho") {
    await g.startKhoKho(p, W);
    await p.tap("out-touch");
    await p.confirm("close-khokho");
  } else if (sport === "Football") {
    await g.kickOff(p);
    if (result !== "draw") await g.goal(p, W);
    await p.confirm("close-football");
  } else {
    await g.startCricket(p, W === "A" ? "A" : "B", "bat");
    const first = await p.tid("batter-pick").getByRole("button").allInnerTexts();
    await p.tid("batter-pick").getByRole("button").nth(0).click();
    await p.tid("batter-pick").getByRole("button").nth(1).click();
    void first;
    await p.tid("bowler-panel").getByRole("button").first().click();
    for (const r of [6, 4, 2, 2, 2, 2]) await g.runs(p, r);
    await p.confirm("start-second-innings");
    await p.tid("batter-pick").getByRole("button").nth(0).click();
    await p.tid("batter-pick").getByRole("button").nth(1).click();
    await p.tid("bowler-panel").getByRole("button").first().click();
    for (const r of result === "draw" ? [6, 4, 2, 2, 2, 2] : [1, 1, 1, 1, 1, 1]) await g.runs(p, r);
    await p.confirm("close-match");
  }
}

const links = async (p: Person, sport: Sport) => {
  const all = await p.page.locator(`main a[href^="/${ROUTE[sport]}/"]`).evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute("href")!));
  return [...new Set(all)];
};

for (const sport of Object.keys(ROUTE) as Sport[]) {
  scene(sport, "a four-entry knockout, to the cup", async (p) => {
    const url = await createTournament(p, sport, "Knockout", `${sport} Cup`, {
      third: true,
      rules: sport === "Cricket" ? () => shortCricket(p) : undefined,
    });
    await addEntries(p, sport);
    await p.tap("start-fixtures");
    await p.button(/^Bracket$/);
    const semis = await links(p, sport);
    await p.truth("normal", "The draw makes two semi-finals that open", "2 match links", semis.length === 2, `${semis.length} match links`, true);
    for (const href of semis) await playOut(p, sport, href);
    await p.page.goto(url);
    await p.button(/^Bracket$/);
    let rest: string[] = [];
    await p.check("normal", "Winners move on: the final and third place can be played", "2", async () => {
      rest = (await links(p, sport)).filter((h) => !semis.includes(h));
      return String(rest.length);
    });
    for (const href of rest) await playOut(p, sport, href);
    await p.page.goto(url);
    await p.check("normal", "A champion is named", /Champion/i, () => p.main(), { shot: true });
    await p.layout("Tournament page");
  });
}

const addFixture = async (p: Person, a: string, b: string, extra: { time?: string; court?: string; ref?: string } = {}) => {
  const box = p.tid("add-match").first();
  if (!(await box.evaluate((e) => (e as HTMLDetailsElement).open))) await box.locator("summary").click();
  await p.tid("fixture-a").first().selectOption({ label: a });
  await p.tid("fixture-b").first().selectOption({ label: b });
  if (extra.time) {
    await p.tid("fixture-date").first().fill("2027-01-09");
    await p.tid("fixture-time").first().fill(extra.time);
  }
  if (extra.court) await p.tid("fixture-court").first().fill(extra.court);
  if (extra.ref) await p.tid("fixture-referee").first().fill(extra.ref);
  await p.tap("add-fixture");
};

scene("Football", "a league with a draw in it", async (p) => {
  const url = await createTournament(p, "Football", "League", "Football League");
  await addEntries(p, "Football", 3);
  await p.tap("start-fixtures");
  await p.button(/^Fixtures$/);
  await addFixture(p, "Patna", "Ranchi", { time: "10:00", court: "Ground 1", ref: "R. Venkatesh" });
  await addFixture(p, "Ranchi", "Gaya", { time: "12:00", court: "Ground 1", ref: "R. Venkatesh" });
  await addFixture(p, "Gaya", "Patna", { time: "14:00", court: "Ground 1", ref: "R. Venkatesh" });
  await p.truth("normal", "The pairings still without a fixture are listed", "none left", (await p.count("missing-pairings")) === 0, "checked");
  const games = await links(p, "Football");
  await p.truth("normal", "Three fixtures added by hand", "3", games.length === 3, String(games.length), true);
  const fixture = async (a: string, b: string) => {
    for (const h of games) {
      await p.page.goto(h);
      await expect(p.page.locator("main")).toContainText(/Info/);
      const t = await p.main();
      if (t.includes(a) && t.includes(b)) return h;
    }
    throw new Error(`no ${a} v ${b}`);
  };
  await playOut(p, "Football", await fixture("Patna", "Ranchi"), "A");
  await playOut(p, "Football", await fixture("Ranchi", "Gaya"), "draw");
  await playOut(p, "Football", await fixture("Gaya", "Patna"), "draw");
  await p.page.goto(url);
  await p.button(/^Table$/);
  await p.check("normal", "A win is worth three, so Patna have four", /Patna\s+2\s+1\s+1\s+0\s+\+1\s+4/, () => p.main(), { shot: true });
  await p.check("edge", "Drawn matches count as finished", /3 of 3 matches finished|Champion/i, () => p.main());
  await p.check("normal", "The league is won", /Champion/i, () => p.main(), { shot: true });
});

scene("Football", "a four-team league after one match", async (p) => {
  const url = await createTournament(p, "Football", "League", "Early League");
  await addEntries(p, "Football", 4);
  await p.tap("start-fixtures");
  await p.button(/^Fixtures$/);
  await addFixture(p, "Patna", "Ranchi");
  const [first] = await links(p, "Football");
  await playOut(p, "Football", first, "A");
  await p.page.goto(url);
  await p.truth("edge", "Nobody is champion after one match of six", "no champion yet", !/Champion/i.test(await p.main()), /Champion/i.test(await p.main()) ? "a champion was named" : "none", true);
});

scene("Kho-kho", "a walkover in a final", async (p) => {
  const url = await createTournament(p, "Kho-kho", "Knockout", "Walkover Cup");
  await addEntries(p, "Kho-kho", 2);
  await p.tap("start-fixtures");
  await p.button(/^Bracket$/);
  const [final] = await links(p, "Kho-kho");
  await p.page.goto(`${final}/score`);
  await expect(p.tid("toss-A")).toBeVisible();
  const way = await p.count("not-played-out");
  await p.truth("edge", "A no-show can be recorded", "a walkover option", way > 0, `${way} offered`, true);
  if (!way) return;
  await p.page.getByText("A side didn\u2019t turn up").click();
  await p.confirm("walkover-A");
  await p.page.goto(url);
  await p.check("edge", "The walkover takes the cup", /Champion\s*Patna/i, () => p.main(), { shot: true });
});

scene("Football", "a level knockout match settled on penalties", async (p) => {
  const url = await createTournament(p, "Football", "Knockout", "Shootout Cup");
  await addEntries(p, "Football", 2);
  await p.tap("start-fixtures");
  await p.button(/^Bracket$/);
  const [final] = await links(p, "Football");
  await p.page.goto(`${final}/score`);
  await g.kickOff(p);
  for (let i = 0; i < 4; i++) await p.confirm("end-period");
  for (let i = 0; i < 3; i++) {
    await p.tap("side-A");
    await p.tap("pen-scored");
    await p.tap("side-B");
    await p.tap("pen-missed");
  }
  await p.confirm("close-football");
  await p.page.goto(url);
  await p.check("edge", "The shootout winner takes the cup", /Champion/i, () => p.main(), { shot: true });
});

scene("Cricket", "a league decided on net run rate", async (p) => {
  const url = await createTournament(p, "Cricket", "League", "Cricket League", {
    rules: () => shortCricket(p),
  });
  await p.check("normal", "The page describes cricket rules", /overs?/, () => p.page.locator("main p").filter({ hasText: "Organiser" }).first().innerText(), { shot: true });
  await addEntries(p, "Cricket", 2);
  await p.tap("start-fixtures");
  await p.button(/^Fixtures$/);
  await addFixture(p, "Patna", "Ranchi");
  const [m] = await links(p, "Cricket");
  if (m) await playOut(p, "Cricket", m);
  await p.page.goto(url);
  await p.button(/^Table$/);
  // 18 off one over against 6 off one over.
  await p.check("normal", "The table shows net run rate", /\+12\.0/, () => p.main(), { shot: true });
});

scene("Cricket", "rules that cannot work, on the tournament form", async (p) => {
  await p.page.goto("/tournaments/new");
  await p.page.getByRole("button", { name: /Cricket/ }).first().click();
  await p.button(/^next$/i);
  await p.page.getByPlaceholder(/Inter-College Sports Meet/).fill("Bad Rules Cup");
  await p.button(/^next$/i);
  await p.button(/^next$/i);
  await p.tid("rule-oversPerInnings").fill("2");
  await p.tid("rule-maxOversPerBowler").fill("1");
  await p.button(/create tournament/i);
  await p.page.waitForTimeout(600);
  // Either answer is fine: refuse it, or shorten what cannot fit. What matters is that the draw then works.
  if (!/\/tournaments\/(?!new)/.test(p.page.url())) return void (await p.truth("failing", "A six-over powerplay in a two-over match is caught on the form", "caught on the form", true, "refused on the form", true));
  await addEntries(p, "Cricket", 4);
  await p.button(/^Knockout$/);
  await p.button(/^Entries/);
  await p.tap("start-fixtures");
  await p.page.waitForTimeout(400);
  const text = await p.main();
  await p.truth("failing", "A six-over powerplay in a two-over match is caught on the form", "caught on the form", !/powerplay cannot/i.test(text), /powerplay cannot/i.test(text) ? "found out at the draw" : "shortened to fit, and the draw works", true);
});

scene("Kabaddi", "a tied final", async (p) => {
  const url = await createTournament(p, "Kabaddi", "Knockout", "Tied Cup");
  await addEntries(p, "Kabaddi", 2);
  await p.tap("start-fixtures");
  await p.button(/^Bracket$/);
  const [final] = await links(p, "Kabaddi");
  await p.page.goto(`${final}/score`);
  await g.startKabaddi(p);
  await g.raid(p, 2);
  await g.raid(p, 2);
  await p.tap("close-kabaddi");
  await p.check("edge", "A knockout match cannot quietly end level", "1", async () => String(await p.count("knockout-decider")), { shot: true });
  if (await p.count("knockout-decider")) {
    await p.button("Golden raid");
    await p.tap("goes-through-B");
  }
  await p.confirm("close-kabaddi").catch(() => undefined);
  await p.page.goto(url);
  await p.check("edge", "The side that won the golden raid takes the cup", /Champion\s*Ranchi/i, () => p.main(), { shot: true });
});

scene("Badminton", "groups then knockout, with clashes and bad entries", async (p) => {
  const { page } = p;
  await createTournament(p, "Badminton", "Groups → Knockout", "Groups Cup");
  await p.tap("start-fixtures");
  await p.check("failing", "Cannot start with nobody in it", /at least two entries/, () => p.main(), { shot: true });
  await page.getByText("Paste a list").click();
  await page.getByLabel("Entries list").fill("Asha\nBina 12345");
  await p.button(/^add all$/i);
  await p.check("failing", "Bad lines are named one by one", /Asha: add their mobile number[\s\S]*Bina/, () => p.main(), { shot: true });
  await page.getByLabel("Entries list").fill("Asha 90000 00100\nAsha 90000 00101");
  await p.button(/^add all$/i);
  await p.check("failing", "The same name twice is refused", /already in the tournament/, () => p.main());
  await page.getByLabel("Entries list").fill("Asha 90000 00100\nBina 90000 00101\nChitra 90000 00102\nDevi 90000 00103");
  await p.button(/^add all$/i);
  await p.button(/^Groups$/);
  await p.shot("groups");
  const auto = page.getByRole("button", { name: /assign|auto|spread|draw/i });
  if (await auto.count()) await auto.first().click();
  await p.button(/^Entries/);
  await p.tap("start-fixtures");
  await p.button(/^Fixtures$/);
  await p.shot("fixtures");
  const box = p.tid("add-match").first();
  await box.locator("summary").click();
  const options = (await p.tid("fixture-a").first().locator("option").allInnerTexts()).filter((o) => PEOPLE.includes(o));
  await addFixture(p, options[0], options[1], { time: "10:00", court: "Court 1", ref: "S. Kumar" });
  await p.tid("fixture-a").first().selectOption({ label: options[0] });
  await p.tid("fixture-b").first().selectOption({ label: options[1] });
  await p.tid("fixture-date").first().fill("2027-01-09");
  await p.tid("fixture-time").first().fill("10:00");
  await p.check("failing", "A player in two places at once is pointed out", "1", async () => String(await p.count("add-clash")), { shot: true });
  await p.tid("fixture-b").first().selectOption({ label: options[0] }).catch(() => undefined);
  await p.tap("add-fixture").catch(() => undefined);
  await p.shot("self match");
});

scene("Athletics", "athletics is not offered as a tournament", async (p) => {
  await p.page.goto("/tournaments/new");
  const shown = await p.page.locator("main").getByRole("button", { name: /athletics/i }).count();
  await p.truth("failing", "A 100 metres cannot be made into a bracket", "not offered", shown === 0, `${shown} offered`, true);
});

// ============================================================================ One meet, every sport
scene("Sports meet", "every sport in one event", async (p) => {
  const { page } = p;
  await page.goto("/meets/new");
  await page.getByPlaceholder(/Sports Meet/i).first().fill("Winter Games");
  await p.button(/^Next/);
  for (const id of ["badminton-singles", "table_tennis-singles", "volleyball-team", "kabaddi-team", "kho_kho-team", "football-team", "cricket-team"]) await p.tap(`meet-${id}`);
  await p.tap((await p.count("meet-athletics-100m")) ? "meet-athletics-100m" : "meet-athletics-team");
  await p.shot("events chosen");
  await p.button(/^Next/);
  await p.button(/^Next/);
  await p.button(/create sports meet/i);
  const made = await page
    .waitForURL(/\/meets\/(?!new)[^/]+$/, { timeout: 4000 })
    .then(() => true)
    .catch(() => false);
  await p.truth("normal", "All eight sports go into one meet", "the meet opens", made, made ? "opened" : (await p.main()).slice(-160), true);
  if (!made) return;
  const meetUrl = page.url();
  const events: [Sport, RegExp][] = [["Badminton", /Badminton/], ["Table tennis", /Table tennis/i], ["Volleyball", /Volleyball/], ["Kabaddi", /^Kabaddi/], ["Kho-kho", /Kho-kho/], ["Football", /Football/], ["Cricket", /Cricket/]];
  for (const [sport, label] of events) {
    await page.goto(meetUrl);
    await page.locator('main a[href^="/tournaments/"]').filter({ hasText: label }).first().click();
    await page.waitForURL(/\/tournaments\//);
    const url = page.url();
    await p.button(/^Entries/);
    const knockout = page.getByRole("button", { name: "Knockout", exact: true });
    if (await knockout.count()) await knockout.first().click();
    await addEntries(p, sport, 2);
    if (sport === "Cricket") {
      const offered = await p.count("change-tournament-rules");
      await p.truth("normal", "Cricket: the organiser can set the overs for the whole event", "a way to change the rules", offered > 0, offered ? "Change button on the event" : "only match by match", true);
      if (offered) {
        await p.tap("change-tournament-rules");
        await shortCricket(p);
        await p.tap("save-tournament-rules");
        await p.check("normal", "Cricket: the event now says one over", /1 over ·/, () => p.text("tournament-rules-line"));
      }
    }
    await p.tap("start-fixtures");
    await p.button(/^Bracket$/);
    const [final] = await links(p, sport);
    if (!final) {
      await p.truth("normal", `${sport}: the final opens from the bracket`, "a match link", false, "no link", true);
      continue;
    }
    await playOut(p, sport, final);
    if (ROUTE[sport] !== "matches") {
      await page.goto(final);
      await expect(p.tid("to-scoring")).toBeVisible();
      const main = await p.main();
      const controls = /do not have scoring access|Undo the last|Close the match|Open the match again|Officials & match number/i.test(main);
      await p.truth("normal", `${sport}: the public page is for watching, with no scoring controls`, "no controls", !controls && /Score this/.test(main), controls ? "the scoring screen again" : "scoreboard, tabs, and a link back to scoring", true);
    }
    await page.goto(url);
    await p.check("normal", `${sport}: the event has a champion`, /Champion/i, () => p.main());
    await page.goto(meetUrl);
    await p.check("normal", `${sport}: the champion shows on the meet`, isSingles(sport) ? /Asha|Bina/ : /Patna|Ranchi/, () => page.locator("main li").filter({ has: page.locator('a[href^="/tournaments/"]').filter({ hasText: label }) }).first().innerText());
  }
  await page.goto(meetUrl);
  await page.locator('main a[href^="/athletics/"]').first().click();
  await page.waitForURL(/\/athletics\//);
  await page.goto(`${page.url()}/score`);
  for (const [bib, name, house] of [["1", "Asha", "Red"], ["2", "Bina", "Blue"], ["3", "Chitra", "red"]]) {
    await p.tid("new-bib").fill(bib);
    await p.tid("new-athlete").fill(name);
    await p.tid("new-team").fill(house);
    await p.tap("add-athlete");
  }
  await p.confirm("start-event");
  await g.timeFor(p, "1", "13.1");
  await g.timeFor(p, "2", "13.5");
  await g.timeFor(p, "3", "13.9");
  await p.confirm("close-event");
  await page.goto(meetUrl);
  await p.check("normal", "Athletics: the winner shows on the meet", /Asha/, () => page.locator("main li").filter({ has: page.locator('a[href^="/athletics/"]') }).first().innerText());
  await p.check("edge", "Two spellings of one house are one house", "2", async () => String(await page.locator('[data-testid="house-table"] li').count()));
  await p.shot("the finished meet", true);
  await p.layout("Meet page");
});

scene("Sports meet", "house points from a race", async (p) => {
  const { page } = p;
  await page.goto("/meets/new");
  await page.getByPlaceholder(/Sports Meet/i).first().fill("House Day");
  await p.button(/^Next/);
  await p.tap("meet-badminton-singles");
  for (let i = 0; i < 2; i++) await p.button(/^Next/);
  await p.button(/create sports meet/i);
  await page.waitForURL(/\/meets\/(?!new)[^/]+$/);
  const meetUrl = page.url();
  await p.button(/\+ Add event/);
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("button", { name: /Athletics/ }).click();
  await p.tap("meet-event-100m");
  await p.tid("meet-event-name").fill("Girls 100m");
  await sheet.getByRole("button", { name: /^Add event$/ }).click();
  await page.locator('main a[href^="/athletics/"]').first().click();
  await page.waitForURL(/\/athletics\//);
  await page.goto(`${page.url()}/score`);
  for (const [bib, name] of [["1", "Asha"], ["2", "Bina"], ["3", "Chitra"]]) {
    await p.tid("new-bib").fill(bib);
    await p.tid("new-athlete").fill(name);
    const house = p.tid("new-team");
    if (await house.count()) await house.fill(bib === "3" ? "Blue" : "Red");
    await p.tap("add-athlete");
  }
  await p.confirm("start-event");
  await g.timeFor(p, "1", "13.1");
  await g.timeFor(p, "2", "13.5");
  await g.timeFor(p, "3", "13.9");
  await p.confirm("close-event");
  await page.goto(meetUrl);
  await p.check("normal", "First and second for Red make eight points, third gives Blue one", /Red[\s\S]*8[\s\S]*Blue[\s\S]*1/, () => p.text("house-table"), { shot: true });
});
