import { expect } from "@playwright/test";
import { squad, type Person } from "./person";

/** What a person does to play each sport, one helper per real action. */

// --- rally -------------------------------------------------------------------------------------------

export async function newRally(p: Person, sport: "Badminton" | "Table tennis" | "Volleyball", a: string, b: string, format: "Singles" | "Doubles" | "Team" = "Singles") {
  const { page } = p;
  await page.goto("/");
  await p.tap("new-match");
  await page.getByRole("button", { name: new RegExp(sport, "i") }).first().click();
  if (format !== "Singles" && sport !== "Volleyball") await page.getByRole("button", { name: new RegExp(`^${format}$`) }).first().click();
  await p.button(/next: players/i);
  if (sport === "Volleyball") {
    for (const [i, name] of [a, b].entries()) await page.getByPlaceholder("e.g. Eagles").nth(i).fill(name);
  }
  const names = page.getByPlaceholder("Name", { exact: true });
  const mobiles = page.getByPlaceholder(/Mobile number \(or email\)/);
  if (format === "Singles" && sport !== "Volleyball") {
    await names.nth(0).fill(a);
    await mobiles.nth(0).fill("9000000011");
    await names.nth(1).fill(b);
    await mobiles.nth(1).fill("9000000012");
  } else if (format === "Doubles") {
    const people = [...a.split("/"), ...b.split("/")].map((x) => x.trim());
    for (const [i, name] of people.entries()) {
      await names.nth(i).fill(name);
      await mobiles.nth(i).fill(`90000000${21 + i}`);
    }
  }
  await p.button(/create match & start scoring/i);
  await page.waitForURL(/\/matches\/.+\/score/);
  return page.url().match(/matches\/([^/]+)\//)![1];
}

export async function startRally(p: Person, winner: string) {
  const { page } = p;
  const toss = page.locator("section", { hasText: "Who won the toss?" });
  await toss.getByRole("button", { name: winner, exact: true }).click();
  await p.button(/save toss/i);
  await p.button(/^start match$/i);
  await expect(page.getByText("+1").first()).toBeVisible();
  // A scorer keeping pace turns the follow-up question off.
  const how = page.getByRole("button", { name: /^How on$/ });
  if (await how.count()) await how.click();
  const who = page.getByRole("button", { name: /^Who on$/ });
  if (await who.count()) await who.click();
}

export async function point(p: Person, name: string) {
  await p.page.getByRole("button", { name: `+1 ${name}` }).first().click();
}

/** Plays a set to this score, in an order that cannot finish it early. */
export async function playSet(p: Person, a: string, b: string, sa: number, sb: number) {
  const lo = Math.min(sa, sb);
  for (let i = 0; i < lo; i++) {
    await point(p, a);
    await point(p, b);
  }
  for (let i = lo; i < Math.max(sa, sb); i++) await point(p, sa > sb ? a : b);
}

export async function closeRally(p: Person) {
  await p.page.getByRole("button", { name: /^close match$/i }).first().click();
  await p.page.getByRole("button", { name: /^close match$/i }).last().click();
}

// --- team sports --------------------------------------------------------------------------------------

export async function newKabaddi(p: Person, a: string, b: string, n = 7) {
  await p.page.goto("/kabaddi/new");
  await p.page.getByPlaceholder(/Raiding team/).fill(a);
  await p.page.getByPlaceholder(/Other team/).fill(b);
  if (n) {
    await p.tid("squad-a").fill(squad("Raja", n));
    await p.tid("squad-b").fill(squad("Babu", n));
  }
  await p.tap("create-kabaddi");
  await p.page.waitForURL(/\/kabaddi\/.+\/score/);
}
export async function startKabaddi(p: Person, first: "A" | "B" = "A") {
  await p.tap(`toss-${first}`);
  await p.tap("start-kabaddi");
  await expect(p.tid("kabaddi-status")).toContainText("Live");
}
export async function raid(p: Person, touches: number, opts: { out?: boolean; bonus?: boolean; raider?: RegExp; tacklers?: RegExp[] } = {}) {
  if (touches) await p.tap(`touches-${touches}`);
  if (opts.raider) await p.tid("raider-picker").getByRole("button", { name: opts.raider }).first().click();
  for (const t of opts.tacklers ?? []) await p.tid("tackler-picker").getByRole("button", { name: t }).first().click();
  if (opts.bonus) await p.tap("bonus-toggle");
  await p.tap(opts.out ? "raider-out" : "raider-safe");
}

export async function newKhoKho(p: Person, a: string, b: string, preset?: string, n = 9) {
  await p.page.goto("/khokho/new");
  await p.tid("team-a").fill(a);
  await p.tid("team-b").fill(b);
  if (n) {
    await p.tid("squad-a").fill(squad("Kiran", n));
    await p.tid("squad-b").fill(squad("Lata", n));
  }
  if (preset) await p.tap(`preset-${preset}`);
  await p.tap("create-khokho");
  await p.page.waitForURL(/\/khokho\/.+\/score/);
}
export async function startKhoKho(p: Person, first: "A" | "B" = "A") {
  await p.tap(`toss-${first}`);
  await p.tap("start-khokho");
  await expect(p.tid("khokho-status")).toContainText("Live");
}

export async function newFootball(p: Person, a: string, b: string, preset?: string, n = 14) {
  await p.page.goto("/football/new");
  await p.tid("team-a").fill(a);
  await p.tid("team-b").fill(b);
  if (n) {
    await p.tid("squad-a").fill(squad("Arun", n));
    await p.tid("squad-b").fill(squad("Bala", n));
  }
  if (preset) await p.tap(`preset-${preset}`);
  await p.tap("create-football");
  await p.page.waitForURL(/\/football\/.+\/score/);
}
export async function kickOff(p: Person, side: "A" | "B" = "A") {
  await p.tap(`toss-${side}`);
  await p.tap("start-football");
  await expect(p.tid("football-status")).toContainText("Live");
}
export async function goal(p: Person, side: "A" | "B", who?: RegExp, how?: string) {
  await p.tap("panel-goal");
  await p.tap(`side-${side}`);
  if (how) await p.tap(`how-${how}`);
  if (who) await p.tid("scorer-picker").getByRole("button", { name: who }).first().click();
  await p.tap("record-goal");
}

// --- cricket -----------------------------------------------------------------------------------------

export async function newCricket(p: Person, o: { a: string; b: string; na?: number; nb?: number; preset?: string; rules?: Record<string, number | boolean> }) {
  await p.page.goto("/cricket/new");
  await p.tid("team-a").fill(o.a);
  await p.tid("team-b").fill(o.b);
  if (o.na !== 0) await p.tid("squad-a").fill(squad("Ajay", o.na ?? 11));
  if (o.nb !== 0) await p.tid("squad-b").fill(squad("Bhim", o.nb ?? 11));
  if (o.preset) await p.tap(`preset-${o.preset}`);
  for (const [k, v] of Object.entries(o.rules ?? {})) {
    if (typeof v === "boolean") await p.tid(`rule-${k}`).setChecked(v);
    else await p.tid(`rule-${k}`).fill(String(v));
  }
  await p.tap("create-cricket");
  await p.page.waitForURL(/\/cricket\/.+\/score/);
}
export async function startCricket(p: Person, winner: "A" | "B" = "A", chose: "bat" | "bowl" = "bat") {
  await p.tap(`toss-${winner}-${chose}`);
  await p.confirm("start-match");
  await expect(p.tid("cricket-status")).toContainText("Live");
}
const exact = (name: string) => new RegExp(`^${name}(,|$)`);
export async function bat(p: Person, name: string) {
  await p.tid("batter-pick").getByRole("button", { name: exact(name) }).click();
}
export async function bowl(p: Person, name: string) {
  await p.tid("bowler-panel").getByRole("button", { name: new RegExp(`${name}(?!\\d)`) }).first().click();
}
export async function openers(p: Person, prefix: string, bowlers: string) {
  await bat(p, `${prefix}1`);
  await bat(p, `${prefix}2`);
  await bowl(p, `${bowlers}1`);
}
export const runs = (p: Person, n: number) => p.tap(`runs-${n}`);
export async function extra(p: Person, kind: "wide" | "no_ball" | "bye" | "leg_bye", n = 0) {
  await p.tap("panel-extra");
  if (n) await p.tap(`extra-runs-${n}`);
  await p.tap(`extra-${kind}`);
}
export async function wicket(p: Person, how: string, fielder?: string) {
  await p.tap("panel-wicket");
  await p.tap(`how-${how}`);
  if (fielder) await p.tid("fielder-pick").getByRole("button", { name: exact(fielder) }).click();
  await p.confirm("record-wicket");
}
/** Bowls these balls, changing the bowler each over and sending in the next batter when one is out. */
export async function balls(p: Person, seq: (number | "W" | "wd" | "nb")[], bowlers: string, batters: string, state = { next: 3, over: 1 }) {
  for (const b of seq) {
    if (await p.count("batters-panel")) await bat(p, `${batters}${state.next++}`);
    if (await p.count("bowler-panel")) await bowl(p, `${bowlers}${(state.over++ % 2) + 1}`);
    if (b === "W") await wicket(p, "bowled");
    else if (b === "wd") await extra(p, "wide");
    else if (b === "nb") await extra(p, "no_ball");
    else await runs(p, b);
  }
  return state;
}

// --- athletics ---------------------------------------------------------------------------------------

export async function newAthletics(p: Person, event: string, field: string, heights?: string, name?: string) {
  await p.page.goto("/athletics/new");
  await p.tap(`event-${event}`);
  if (name) await p.tid("event-name").fill(name);
  if (heights) await p.tid("heights").fill(heights);
  await p.tid("field-list").fill(field);
  await p.tap("create-athletics");
  await p.page.waitForURL(/\/athletics\/.+\/score/);
}
export async function timeFor(p: Person, bib: string, t: string) {
  await p.tap(`pick-${bib}`);
  await p.tid("time-input").fill(t);
  await p.tap("save-time");
}
