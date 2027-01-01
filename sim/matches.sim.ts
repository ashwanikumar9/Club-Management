import { expect, test } from "@playwright/test";
import { Person, squad } from "./person";
import * as g from "./games";

const scene = (sport: string, name: string, body: (p: Person) => Promise<void>) =>
  test(`${sport}: ${name}`, async ({ page }) => {
    const p = new Person(page, sport, name);
    await p.play(async () => {
      await p.signIn();
      await body(p);
    });
  });

// ===================================================================================== Badminton
scene("Badminton", "three-game singles with a deuce game", async (p) => {
  await g.newRally(p, "Badminton", "Riya", "Karan");
  await p.shot("before the toss");
  await g.startRally(p, "Riya");
  await g.playSet(p, "Riya", "Karan", 21, 15);
  await p.check("normal", "First game closes at 21-15", /Game 2 of 3/, () => p.main());
  await g.playSet(p, "Riya", "Karan", 22, 24);
  await p.check("edge", "A deuce game runs to 24-22", /Game 3 of 3/, () => p.main(), { shot: true });
  await g.playSet(p, "Riya", "Karan", 21, 19);
  await p.check("normal", "The match is won two games to one", /Riya wins the match/, () => p.main());
  await p.check("failing", "No more points once it is won", "0", async () => String(await p.page.getByRole("button", { name: /^\+1 / }).count()));
  await g.closeRally(p);
  await p.check("normal", "Closed match reads Final", /Final/i, () => p.main(), { shot: true });
});
scene("Badminton", "30-29 golden point, undo and a reload", async (p) => {
  await g.newRally(p, "Badminton", "Riya", "Karan");
  await g.startRally(p, "Karan");
  for (let i = 0; i < 29; i++) {
    await g.point(p, "Riya");
    await g.point(p, "Karan");
  }
  await p.check("edge", "29-all is still going", /Game 1 of 3/, () => p.main());
  await g.point(p, "Riya");
  await p.check("edge", "30-29 ends the game", /Game 2 of 3/, () => p.main(), { shot: true });
  await p.page.getByRole("button", { name: /^↶?\s*Undo/ }).first().click();
  await p.check("edge", "Undo reopens the finished game", /Game 1 of 3/, () => p.main());
  await p.page.reload();
  await p.check("edge", "A reload keeps the score", /29/, () => p.main());
});
scene("Badminton", "retirement, and what is refused", async (p) => {
  const { page } = p;
  await page.goto("/");
  await p.tap("new-match");
  await p.button(/badminton/i);
  await p.button(/next: players/i);
  await p.button(/create match/i);
  await p.check("failing", "A match with no players is refused in words", /Enter both players/, () => p.main(), { shot: true });
  await g.newRally(p, "Badminton", "Riya", "Karan");
  await g.startRally(p, "Riya");
  for (let i = 0; i < 5; i++) await g.point(p, "Riya");
  await p.button(/close match early/i);
  const confirm = page.getByRole("button", { name: /^close match$/i }).last();
  await p.truth("failing", "Cannot close early without saying how it ended", "button disabled", await confirm.isDisabled(), `disabled=${await confirm.isDisabled()}`);
  await page.getByText(/Karan retired|Karan.*retired|Riya wins/i).first().click();
  await confirm.click();
  await p.check("normal", "A retirement gives the win to the other player", /Riya/, () => p.main(), { shot: true });
  await p.become("9111111111");
  await p.check("failing", "A stranger cannot score", /don't have scoring access|closed/i, () => p.main());
});

// =================================================================================== Table tennis
scene("Table tennis", "best of five with a deuce", async (p) => {
  await g.newRally(p, "Table tennis", "Meera", "Sana");
  await g.startRally(p, "Meera");
  await g.playSet(p, "Meera", "Sana", 11, 7);
  await g.playSet(p, "Meera", "Sana", 10, 12);
  await p.check("edge", "12-10 deuce closes the game", /Game 3 of 5/, () => p.main());
  await g.playSet(p, "Meera", "Sana", 11, 0);
  await g.playSet(p, "Meera", "Sana", 11, 9);
  await p.check("normal", "Three games to one wins it", /Meera wins the match/, () => p.main(), { shot: true });
  await g.closeRally(p);
});
scene("Table tennis", "doubles", async (p) => {
  await g.newRally(p, "Table tennis", "Meera / Karan", "Sana / Rahul", "Doubles");
  await g.startRally(p, "Meera / Karan");
  for (let i = 0; i < 3; i++) await g.playSet(p, "Meera / Karan", "Sana / Rahul", 11, 3 + i);
  await p.check("normal", "A pair wins in straight games", /wins the match/, () => p.main(), { shot: true });
});

// ===================================================================================== Volleyball
scene("Volleyball", "five sets with a deciding toss", async (p) => {
  await g.newRally(p, "Volleyball", "Eagles", "Hawks", "Team");
  await g.startRally(p, "Eagles");
  await g.playSet(p, "Eagles", "Hawks", 25, 20);
  await g.playSet(p, "Eagles", "Hawks", 23, 25);
  await g.playSet(p, "Eagles", "Hawks", 27, 25);
  await g.playSet(p, "Eagles", "Hawks", 18, 25);
  await p.check("edge", "A fresh toss is asked for before the fifth", /New toss for the deciding set/, () => p.main(), { shot: true });
  await p.button(/start the deciding set/i);
  await g.playSet(p, "Eagles", "Hawks", 15, 12);
  await p.check("normal", "The fifth set is to 15", /Eagles wins the match/, () => p.main(), { shot: true });
  await g.closeRally(p);
});

// ======================================================================================== Kabaddi
scene("Kabaddi", "a half with every kind of raid", async (p) => {
  await g.newKabaddi(p, "Patna", "Bengal");
  await p.truth("failing", "Cannot start before the toss", "disabled", await p.tid("start-kabaddi").isDisabled(), "checked");
  await g.startKabaddi(p);
  // An independent tally, kept the way a person at the table would.
  let a = 0, b = 0;
  await g.raid(p, 2, { raider: /Raja1,/ }); a += 2;
  await p.check("normal", "Two touches score two", String(a), () => p.text("score-A"), { shot: true });
  await g.raid(p, 0, { out: true, tacklers: [/Raja2,/, /Raja3,/] }); a += 1;
  await p.check("normal", "A tackle scores one to the defence", String(a), () => p.text("score-A"));
  await p.check("normal", "And the raider leaves the mat", /^5 on mat|^4 on mat/, () => p.text("on-mat-B"));
  await g.raid(p, 0, { raider: /Raja1,/ });
  await g.raid(p, 1, { raider: /Babu1,/, bonus: true }); b += 2;
  await p.check("normal", "Touch plus bonus scores two", String(b), () => p.text("score-B"));
  await p.tap("kabaddi-undo");
  await p.check("edge", "Undo takes the raid back", "0", () => p.text("score-B"));
  await p.layout("Kabaddi scorer");
  await p.confirm("next-half");
  await p.check("normal", "The second half starts", /Half 2 of 2/, () => p.main());
  await p.confirm("close-kabaddi");
  await p.check("normal", "Closed at the right score", "Final", () => p.text("kabaddi-status"), { shot: true });
  await p.check("failing", "A closed match offers no scoring", "0", async () => String(await p.count("raider-safe")));
});
scene("Kabaddi", "all-out, super tackle, do-or-die and a tie", async (p) => {
  await g.newKabaddi(p, "Patna", "Bengal");
  await g.startKabaddi(p);
  await g.raid(p, 4);
  await g.raid(p, 0);
  await g.raid(p, 0, { out: true });
  await p.check("edge", "Three defenders make it a super tackle worth two", "2", () => p.text("score-B"), { shot: true });
  await g.raid(p, 0);
  await g.raid(p, 0);
  await p.check("edge", "Two empty raids make the third do-or-die", "1", async () => String(await p.count("do-or-die")), { shot: true });
  const before = Number(await p.text("score-A"));
  await g.raid(p, 0);
  await p.check("edge", "An empty do-or-die raid puts the raider out and gives the defence a point", String(before + 1), () => p.text("score-A"), { shot: true });
  await p.confirm("close-kabaddi");
  await p.shot("result");
});
scene("Kabaddi", "no squads, names only", async (p) => {
  await g.newKabaddi(p, "Patna", "Bengal", 0);
  await g.startKabaddi(p);
  await g.raid(p, 7);
  await p.check("edge", "Seven touches is an all-out worth nine", "9", () => p.text("score-A"), { shot: true });
});

// ======================================================================================= Kho-kho
scene("Kho-kho", "four turns and a result", async (p) => {
  await g.newKhoKho(p, "Pune", "Nagpur");
  await g.startKhoKho(p);
  await p.tap("khokho-clock");
  await p.tid("chaser-picker").getByRole("button", { name: /Kiran1,/ }).click();
  await p.tid("runner-picker").getByRole("button", { name: /Lata1,/ }).click();
  await p.tap("out-touch");
  await p.tap("out-pole_dive");
  await p.tap("out-sky_dive");
  await p.check("normal", "Three outs score three", "3", () => p.text("score-A"), { shot: true });
  await p.check("edge", "Three out brings in the next batch", /Batch 2/, () => p.text("khokho-batch"));
  await p.confirm("end-turn");
  await p.check("normal", "The sides swap", /Chasing/i, () => p.text("role-B"));
  await p.tap("out-touch");
  await p.tap("out-boundary");
  await p.confirm("end-turn");
  await p.tap("out-touch");
  await p.confirm("end-turn");
  await p.tap("out-touch");
  await p.tap("khokho-undo");
  await p.check("edge", "Undo takes the out back", "2", () => p.text("score-B"));
  await p.layout("Kho-kho scorer");
  await p.confirm("close-khokho");
  await p.check("normal", "Pune win 4-2", "4", () => p.text("score-A"), { shot: true });
});
scene("Kho-kho", "level after two innings needs an extra one", async (p) => {
  await g.newKhoKho(p, "Pune", "Nagpur", "school");
  await g.startKhoKho(p);
  for (let t = 0; t < 4; t++) {
    await p.tap("out-touch");
    if (t < 3) {
      const hint = await p.tid("end-turn-hint").innerText();
      if (t === 0) await p.truth("edge", "The end-turn hint matches the turn length", "says five minutes", /five|5/i.test(hint), hint);
      await p.confirm("end-turn");
    }
  }
  await p.check("edge", "A level match offers an extra innings", /extra innings/i, () => p.main(), { shot: true });
  await p.tap("extra-innings");
  await p.confirm("end-turn");
  await p.tap("out-touch");
  await p.confirm("end-turn");
  await p.confirm("close-khokho");
  await p.check("normal", "The extra innings decides it", /Final/, () => p.text("khokho-status"), { shot: true });
});

// ======================================================================================= Football
scene("Football", "goals, cards, substitutions and an own goal", async (p) => {
  await g.newFootball(p, "Mohun", "Salgaocar");
  await g.kickOff(p);
  await p.tap("football-clock");
  await g.goal(p, "A", /Arun9,/);
  await g.goal(p, "B", /Arun4,/, "own_goal");
  await p.check("normal", "An own goal counts for the other side", "1", () => p.text("score-B"), { shot: true });
  await p.tap("panel-card");
  await p.tap("side-B");
  for (let i = 0; i < 2; i++) {
    await p.tid("card-picker").getByRole("button", { name: /Bala5,/ }).click();
    await p.tap("card-yellow");
  }
  await p.check("edge", "Two yellows leave ten on the pitch", "10", () => p.text("on-pitch-B"));
  const again = p.tid("card-picker").getByRole("button", { name: /Bala5,/ });
  if (await again.count()) {
    await again.click();
    await p.tap("card-yellow");
  }
  const feed = await p.main();
  const booked = (feed.match(/Yellow card for Bala5/g) ?? []).length;
  await p.truth("failing", "A player already sent off cannot be booked again", "one yellow, then off", booked === 1, `${booked} plain yellows recorded`, true);
  await p.tap("panel-sub");
  await p.tap("side-A");
  await p.tid("sub-off").getByRole("button", { name: /Arun9,/ }).click();
  await p.tid("sub-on").getByRole("button", { name: /Arun12,/ }).click();
  await p.tap("record-sub");
  await p.check("normal", "One of five substitutions used", /4 of 5 left/, () => p.main());
  await p.tap("record-sub");
  await p.check("failing", "A substitution with nobody chosen is refused", /choose|pick|who/i, () => p.main());
  await p.confirm("end-period");
  await g.goal(p, "A", /Arun10,/);
  await p.layout("Football scorer");
  await p.confirm("close-football");
  await p.check("normal", "Mohun win 2-1", /2.{1,3}1/, () => p.text("football-result"), { shot: true });
});
scene("Football", "extra time and penalties", async (p) => {
  await g.newFootball(p, "Mohun", "Salgaocar");
  await g.kickOff(p);
  await g.goal(p, "A");
  await g.goal(p, "B");
  for (let i = 0; i < 4; i++) await p.confirm("end-period");
  await p.check("edge", "Level after extra time goes to penalties", /Penalties/, () => p.text("football-period"), { shot: true });
  for (let i = 0; i < 3; i++) {
    await p.tap("side-A");
    await p.tap("pen-scored");
    await p.tap("side-B");
    await p.tap("pen-missed");
  }
  await p.check("edge", "Three-nil up after three each settles it", /Mohun win it/, () => p.main());
  if (await p.count("football-undo")) {
    await p.tap("football-undo");
    await p.check("edge", "A kick can be taken back", "3", () => p.text("pens-A").then((t) => t.replace(/\D/g, "")));
    await p.tap("side-B");
    await p.tap("pen-missed");
  } else await p.truth("edge", "A kick can be taken back", "an undo button", false, "no undo during the shootout", true);
  await p.confirm("close-football");
  await p.check("normal", "Recorded as won on penalties", /pen/i, () => p.text("football-result"), { shot: true });
});

// ======================================================================================== Cricket
scene("Cricket", "a two-over match won in the chase", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", preset: "t10", rules: { oversPerInnings: 2, maxOversPerBowler: 1, powerplayOvers: 0 } });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await p.check("failing", "Two openers and a bowler before the first ball", "1", async () => String(await p.count("scoring-pad")));
  await g.balls(p, [1, 4, 0, "wd", 2, 1, 6, 0, 1, 1, 0, 4, 2], "Bhim", "Ajay");
  // 1+4+0+1+2+1+6 | 0+1+1+0+4+2 = 15 + 8
  await p.check("normal", "Twelve legal balls end the innings at 23", /23\/0/, () => p.text("cricket-score"), { shot: true });
  await p.check("normal", "The target is one more", /need 24/i, () => p.main());
  await p.confirm("start-second-innings");
  await g.bat(p, "Bhim1");
  await g.bat(p, "Bhim2");
  await g.bowl(p, "Ajay1");
  await g.balls(p, [6, 6, 6, 6], "Ajay", "Bhim");
  await p.check("normal", "Passing the target wins the match", /Ranchi win by 10 wickets/, () => p.text("cricket-state"));
  await p.check("normal", "Scoring stops once the chase is won", "0", async () => String(await p.count("scoring-pad")));
  await p.check("normal", "The match can be closed", "1", async () => String(await p.count("close-match")), { shot: true });
  await p.confirm("close-match");
  await p.check("normal", "Closed match reads Final", "Final", () => p.text("cricket-status"), { shot: true });
});
scene("Cricket", "a slip on the last ball of an over", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi" });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await g.balls(p, [0, 0, 0, 0, 0, 4], "Bhim", "Ajay");
  await p.check("edge", "A wrong sixth ball can still be undone", "1", async () => String(await p.count("cricket-undo")), { shot: true });
});
scene("Cricket", "a side with eight players in an eleven-a-side match", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", na: 3, nb: 4 });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await g.wicket(p, "bowled");
  await g.bat(p, "Ajay3");
  await g.wicket(p, "caught", "Bhim2");
  await p.shot("nobody left to bat");
  if (await p.count("all-out")) await p.confirm("all-out");
  await p.check("edge", "No batters left means all out", "1", async () => String(await p.count("innings-break")), { shot: true });
});
scene("Cricket", "no squads entered", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", na: 0, nb: 0 });
  await g.startCricket(p);
  const add = async (name: string, number: string) => {
    await p.tid("add-player-number").first().fill(number);
    await p.tid("add-player-name").first().fill(name);
    await p.tap("add-player-save");
  };
  if (await p.count("add-player")) {
    await add("Asha", "7");
    await add("Bina", "9");
    await g.bat(p, "Asha");
    await g.bat(p, "Bina");
    await add("Chitra", "3");
    await g.bowl(p, "Chitra");
  }
  await p.check("edge", "Teams with no names typed can still be scored", "1", async () => String(await p.count("scoring-pad")), { shot: true });
  if (await p.count("scoring-pad")) {
    await g.runs(p, 4);
    await p.check("normal", "And the runs go to the name just typed", /Asha.*4 \(1\)/, () => p.text("at-crease-striker"));
  }
});
scene("Cricket", "last man stands", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", na: 3, nb: 3, preset: "tape_ball", rules: { playersPerSide: 3 } });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await g.wicket(p, "bowled");
  await g.bat(p, "Ajay3");
  await g.wicket(p, "bowled");
  await p.check("edge", "The last batter carries on alone", "1", async () => String(await p.count("scoring-pad")), { shot: true });
  if (await p.count("scoring-pad")) {
    await g.runs(p, 1);
    await p.check("edge", "Alone, a single keeps the strike", /Ajay2/, () => p.text("at-crease-striker"));
    await g.wicket(p, "bowled");
    await p.check("edge", "And the innings ends when the last one is out", "1", async () => String(await p.count("innings-break")), { shot: true });
  }
});
scene("Cricket", "free hit, run out and a tie", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", rules: { oversPerInnings: 1, maxOversPerBowler: 1, powerplayOvers: 0 } });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await g.extra(p, "no_ball");
  await p.check("normal", "A no ball gives a free hit", "1", async () => String(await p.count("free-hit")));
  await g.extra(p, "wide");
  await p.check("edge", "A wide does not use the free hit up", "1", async () => String(await p.count("free-hit")), { shot: true });
  await g.runs(p, 0);
  await g.wicket(p, "run_out", "Bhim3");
  await g.bat(p, "Ajay3");
  for (let i = 0; i < 4; i++) await g.runs(p, 1);
  await p.check("normal", "Six runs in the over", /6\/1/, () => p.text("cricket-score"));
  await p.confirm("start-second-innings");
  await g.bat(p, "Bhim1");
  await g.bat(p, "Bhim2");
  await g.bowl(p, "Ajay1");
  for (let i = 0; i < 6; i++) await g.runs(p, 1);
  await p.check("edge", "Level scores are a tie", /tied/i, () => p.text("cricket-state"), { shot: true });
});
scene("Cricket", "a run out with runs completed, and penalty runs", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi" });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await p.tap("panel-wicket");
  await p.tap("how-run_out");
  await p.check("edge", "Runs completed before a run out can be entered", "true", async () => String(/runs (completed|run|scored)/i.test(await p.text("wicket-sheet"))), { shot: true });
  if (await p.count("ran-1")) {
    await p.tap("ran-1");
    await p.confirm("record-wicket");
    await p.check("edge", "The completed run counts", /^1\/1/, () => p.text("cricket-score"));
    await p.tap("faces-other");
    await g.bat(p, "Ajay3");
    await p.check("edge", "The scorer says who faces next", /Ajay2/, () => p.text("at-crease-striker"), { shot: true });
  }
  await p.tap("panel-more");
  await p.confirm("penalty-B");
  await p.check("edge", "Penalty runs to the fielding side are kept somewhere", /Ranchi.{0,40}5|5 penalty runs to Ranchi/i, () => p.main(), { shot: true });
  await p.confirm("cricket-undo");
  await p.tap("panel-wicket");
  await p.tap("how-stumped");
  if (await p.count("off-wide")) {
    await p.tap("off-wide");
    await p.confirm("record-wicket");
    await p.check("edge", "A stumping off a wide is a wicket and a run", /^2\/2/, () => p.text("cricket-score"), { shot: true });
  }
});
scene("Cricket", "a batter retires hurt and comes back", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", na: 4 });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  await p.tap("panel-more");
  const retire = p.page.getByRole("button", { name: /Ajay1 retires hurt/ });
  await retire.click();
  await p.page.getByRole("button", { name: /Tap again/ }).first().click();
  await g.bat(p, "Ajay3");
  await g.wicket(p, "bowled");
  await p.check("edge", "Somebody who retired hurt can return", "1", async () => String(await p.tid("batter-pick").getByRole("button", { name: /^Ajay1,/ }).count()), { shot: true });
  if (await p.tid("batter-pick").getByRole("button", { name: /^Ajay1,/ }).count()) {
    await g.bat(p, "Ajay1");
    await p.check("edge", "And bats on", /Ajay1/, async () => (await p.text("at-crease-striker")) + (await p.text("at-crease-non-striker")));
  }
});
scene("Cricket", "undo, all the way back into the first innings", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi", rules: { oversPerInnings: 1 } });
  await g.startCricket(p);
  await g.openers(p, "Ajay", "Bhim");
  for (let i = 0; i < 6; i++) await g.runs(p, 1);
  await p.confirm("start-second-innings");
  await p.check("normal", "The second innings opens", /2nd innings/, () => p.text("cricket-innings"));
  await p.confirm("cricket-undo");
  await p.check("edge", "Undo goes back to the innings break", "1", async () => String(await p.count("innings-break")), { shot: true });
  await p.confirm("cricket-undo");
  await p.check("edge", "And then takes back the last ball", /5\/0/, () => p.text("cricket-score"));
});
scene("Cricket", "a walkover, and a match opened again", async (p) => {
  await g.newCricket(p, { a: "Patna", b: "Ranchi" });
  await p.page.getByText("A side didn\u2019t turn up").click();
  await p.confirm("walkover-B");
  await p.check("edge", "A side that does not turn up loses by walkover", /Ranchi win by walkover/, () => p.text("cricket-state"), { shot: true });
  await p.confirm("reopen-match");
  await p.check("edge", "The organiser can open a closed match again", "Live", () => p.text("cricket-status"));
});

// ====================================================================================== Athletics
scene("Athletics", "a 100 metres with a DQ, a tie and wind", async (p) => {
  await g.newAthletics(p, "100m", "101 Asha\n102 Bina\n103 Chitra\n104 Devi");
  await p.confirm("start-event");
  await p.tid("wind-input").fill("2.4");
  await p.tid("wind-input").blur();
  await g.timeFor(p, "101", "12.34");
  await g.timeFor(p, "102", "12.34");
  await g.timeFor(p, "103", "12.90");
  await p.tap("pick-104");
  await p.tap("status-dq");
  await p.check("edge", "Equal times share first and nobody is second", /3\s+103/, () => p.text("result-table"), { shot: true });
  await p.tap("pick-101");
  await p.tid("time-input").fill("1.2");
  await p.tap("save-time");
  await p.check("failing", "An impossible time is refused", /too fast|already has/i, () => p.main());
  await p.confirm("close-event");
  await p.check("normal", "The event closes with a result", "Finished", () => p.text("athletics-status"), { shot: true });
});
scene("Athletics", "twelve sprinters on an eight-lane track", async (p) => {
  await g.newAthletics(p, "100m", Array.from({ length: 12 }, (_, i) => `${201 + i} Run${i + 1}`).join("\n"));
  await p.check("edge", "A field bigger than the track can be split into heats", "true", async () => String(/heat/i.test(await p.main())), { shot: true });
  if (!(await p.count("split-heats"))) return;
  await p.tap("split-heats");
  await p.confirm("start-event");
  // Run1, 3, 5… are in heat one and run faster the lower their number.
  for (let i = 0; i < 12; i += 2) await g.timeFor(p, String(201 + i), (12 + i * 0.1).toFixed(2));
  await p.check("normal", "Heat two is next once heat one is in", "Heat 2", () => p.text("athletics-round"), { shot: true });
  for (let i = 1; i < 12; i += 2) await g.timeFor(p, String(201 + i), (12 + i * 0.1).toFixed(2));
  await p.check("normal", "Three from each heat and the two fastest losers go through", /Make the final with 8/, () => p.text("make-final"), { shot: true });
  await p.tap("make-final");
  await p.check("normal", "The fastest runner gets lane four", "4", () => p.tid("lane-201").inputValue(), { shot: true });
  for (let i = 0; i < 8; i++) await g.timeFor(p, String(201 + i), (11.5 + i * 0.1).toFixed(2));
  await p.check("normal", "The final decides it", /Run1 won in 11.50/, () => p.text("athletics-state"));
  await p.confirm("close-event");
  await p.check("normal", "Those out in the heats are placed below the finalists", /12/, () => p.text("placing-212"), { shot: true });
});
scene("Athletics", "shot put with the cut after three", async (p) => {
  await g.newAthletics(p, "shot_put", Array.from({ length: 9 }, (_, i) => `${301 + i} Put${i + 1}`).join("\n"));
  await p.confirm("start-event");
  for (let round = 1; round <= 3; round++)
    for (let i = 0; i < 9; i++) {
      await p.tid("mark-input").fill(`${(9 + i * 0.2 + round * 0.05).toFixed(2)}`);
      await p.tap("save-mark");
    }
  await p.check("edge", "Nobody has won while throws are left", /under way|In progress/i, () => p.text("athletics-state"));
  for (let i = 0; i < 8; i++) await p.tap("attempt-pass");
  await p.check("edge", "Only the best eight take a fourth throw", /Attempt 5/, () => p.text("attempt-panel"), { shot: true });
});
scene("Athletics", "high jump to a jump-off", async (p) => {
  await g.newAthletics(p, "high_jump", "401 Asha\n402 Bina\n403 Chitra", "150");
  await p.confirm("start-event");
  for (const bib of ["401", "402", "403"]) await p.tap(`height-${bib}-clear`);
  await p.check("edge", "Another height can be added during the event", "true", async () => String((await p.tid("height-panel").getByRole("textbox").count()) > 0), { shot: true });
  if (!(await p.count("next-height"))) return;
  await p.tid("next-height").fill("155");
  await p.tap("set-next-height");
  // Chitra misses twice, passes, and has one jump left at the next bar.
  await p.tap("height-403-fail");
  await p.tap("height-403-fail");
  await p.tap("height-403-pass");
  await p.tap("height-401-clear");
  await p.tap("height-402-clear");
  await p.tap("set-next-height");
  await p.tap("height-403-fail");
  await p.check("edge", "Three misses in a row across two heights and an athlete is out", "0", async () => String(await p.count("height-403-fail")), { shot: true });
  for (const bib of ["401", "402"]) for (let i = 0; i < 3; i++) await p.tap(`height-${bib}-fail`);
  await p.check("edge", "A tie for first offers a jump-off", "1", async () => String(await p.count("jump-off")), { shot: true });
  await p.tap("jump-off-402");
  await p.check("edge", "The jump-off decides first and second", /Bina won with 1.55/, () => p.text("athletics-state"));
  await p.confirm("close-event");
  await p.shot("jump-off result");
});
scene("Athletics", "a decathlon", async (p) => {
  await g.newAthletics(p, "decathlon", "501 Mayer\n502 Rival");
  await p.confirm("start-event");
  await p.check("normal", "A decathlon can be scored", "true", async () => String((await p.count("combined-panel")) > 0), { shot: true });
  if (!(await p.count("combined-panel"))) return;
  // Kevin Mayer's world record, typed in as it happened.
  const marks = { "100m": "10.55", long_jump: "7.80", shot_put: "16.00", high_jump: "2.05", "400m": "48.42", "110mh": "13.75", discus: "50.54", pole_vault: "5.45", javelin: "71.90", "1500m": "4:36.11" };
  for (const [key, mark] of Object.entries(marks)) {
    await p.tap(`combined-${key}`);
    await p.tid("combined-mark-501").fill(mark);
    await p.tid("combined-mark-501").blur();
    await p.page.waitForTimeout(60);
  }
  await p.check("normal", "The world record adds up to 9,126 points", /9126/, () => p.text("result-table"), { shot: true });
  await p.tap("combined-100m");
  await p.tid("combined-mark-502").fill("fast");
  await p.tid("combined-mark-502").blur();
  await p.check("failing", "A mark that is not a mark is refused", /not a mark I can read/, () => p.main());
});
scene("Athletics", "athletes with a house", async (p) => {
  await g.newAthletics(p, "200m", "601 Asha");
  await p.check("normal", "A house can be given to an athlete", "true", async () => String((await p.tid("entry-panel").getByPlaceholder(/house/i).count()) > 0), { shot: true });
  if (!(await p.count("house-of-601"))) return;
  await p.tid("house-of-601").fill("Red House");
  await p.tid("house-of-601").blur();
  await p.page.reload();
  await p.check("edge", "And is still there after a reload", "Red House", () => p.tid("house-of-601").inputValue());
});
export { expect, squad };
