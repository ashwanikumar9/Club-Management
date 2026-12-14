/**
 * Recording a football match.
 *
 * Access rules and the active-scorer handover are shared with the other sports, so what is tested
 * here is football's own: the own-goal squad check, the substitution allowance, periods that skip
 * what the rules do not play, and extra time and penalties being addable to a match already running.
 */
import { describe, expect, it } from "vitest";
import { footballState } from "@/lib/football/engine";
import {
  addExtraTime,
  addPenaltyShootout,
  changeFootballRules,
  closeFootballMatch,
  createFootballMatch,
  FootballError,
  goToPenalties,
  nextPeriod,
  recordCard,
  recordGoal,
  recordShootoutKick,
  recordSubstitution,
  reopenFootballMatch,
  setKickOff,
  startFootballMatch,
  toggleFootballClock,
  undoLastFootball,
} from "@/lib/football/mutations";
import { FOOTBALL_RULES, periodKind } from "@/lib/football/rules";
import type { FootballMatch, FootballRules } from "@/lib/football/types";

const S = "9000000001";
const STRANGER = "9000000002";

const squad = (prefix: string, n: number) =>
  Array.from({ length: n }, (_, i) => ({ name: `${prefix}${i + 1}`, starting: i < 11, keeper: i === 0 }));

function fresh(rules: FootballRules = FOOTBALL_RULES) {
  return createFootballMatch({
    title: "",
    venue: "Rajgir",
    livestreamUrl: "",
    rules,
    sides: { A: { name: "Patna", players: squad("A", 14) }, B: { name: "Railways", players: squad("B", 14) } },
    organiser: S,
  });
}

const live = (rules: FootballRules = FOOTBALL_RULES): FootballMatch =>
  startFootballMatch(setKickOff(fresh(rules), S, "A"), S);

describe("starting", () => {
  it("refuses to start without the toss", () => {
    expect(() => startFootballMatch(fresh(), S)).toThrow(FootballError);
  });

  it("starts the clock with the match", () => {
    const m = live();
    expect(m.clock).toHaveLength(1);
    expect(m.clock![0]).toMatchObject({ action: "start", period: 1 });
  });

  it("refuses scoring from someone with no access", () => {
    expect(() => recordGoal(live(), STRANGER, { side: "A" })).toThrow(FootballError);
  });
});

describe("goals", () => {
  it("records a goal for the side given", () => {
    const m = recordGoal(live(), S, { side: "B" }).match;
    expect(footballState(m).score).toEqual({ A: 0, B: 1 });
  });

  it("stamps the clock reading so the feed can give a minute", () => {
    const m = recordGoal(live(), S, { side: "A", atMs: 23 * 60_000 }).match;
    expect(m.events[0]).toMatchObject({ atMs: 23 * 60_000 });
  });

  it("takes an own goal's scorer from the other side's squad", () => {
    const base = live();
    const bPlayer = base.sides.B.players[3].id;
    const m = recordGoal(base, S, { side: "A", how: "own_goal", scorerId: bPlayer }).match;
    expect(footballState(m).score).toEqual({ A: 1, B: 0 });
  });

  it("refuses an own goal credited to a player on the benefiting side", () => {
    const base = live();
    const aPlayer = base.sides.A.players[3].id;
    expect(() => recordGoal(base, S, { side: "A", how: "own_goal", scorerId: aPlayer })).toThrow(/other side/i);
  });

  it("refuses a scorer who is not in the squad", () => {
    expect(() => recordGoal(live(), S, { side: "A", scorerId: "nobody" })).toThrow(/not in this side/i);
  });

  it("refuses an assist on a penalty or an own goal, rather than quietly dropping it", () => {
    const base = live();
    const a = base.sides.A.players[2].id;
    const b = base.sides.A.players[3].id;
    expect(() => recordGoal(base, S, { side: "A", how: "penalty", scorerId: a, assistId: b })).toThrow(/no assist/i);
    expect(() =>
      recordGoal(base, S, { side: "A", how: "own_goal", scorerId: base.sides.B.players[0].id, assistId: b }),
    ).toThrow(/no assist/i);
  });

  it("refuses an assist from the other side", () => {
    const base = live();
    expect(() => recordGoal(base, S, { side: "A", scorerId: base.sides.A.players[1].id, assistId: base.sides.B.players[1].id })).toThrow(
      /scoring side/i,
    );
  });

  it("refuses a goal during the shootout", () => {
    let m = nextPeriod(live(), S);
    m = goToPenalties(m, S);
    expect(() => recordGoal(m, S, { side: "A" })).toThrow(/shootout is on/i);
  });
});

describe("substitutions", () => {
  it("refuses more than the allowance", () => {
    let m = live({ ...FOOTBALL_RULES, substitutions: 1 });
    const off = footballState(m).sides.A.onPitch[0];
    m = recordSubstitution(m, S, { side: "A", offId: off, onId: m.sides.A.players[12].id });
    expect(() =>
      recordSubstitution(m, S, { side: "A", offId: footballState(m).sides.A.onPitch[0], onId: m.sides.A.players[13].id }),
    ).toThrow(/used all 1 substitutions/i);
  });

  it("refuses bringing on a player who is already on", () => {
    const m = live();
    const on = footballState(m).sides.A.onPitch[0];
    expect(() => recordSubstitution(m, S, { side: "A", onId: on })).toThrow(/already on the pitch/i);
  });

  it("refuses taking off a player who is not on", () => {
    const m = live();
    expect(() => recordSubstitution(m, S, { side: "A", offId: m.sides.A.players[12].id })).toThrow(/not on the pitch/i);
  });
});

describe("periods", () => {
  it("moves to the next period and pauses the clock", () => {
    const m = nextPeriod(live(), S);
    expect(m.period).toBe(2);
    expect(m.clock!.at(-1)).toMatchObject({ action: "pause", period: 1 });
  });

  it("refuses to play on past regulation when the sides are not level", () => {
    let m = recordGoal(live(), S, { side: "A" }).match;
    m = nextPeriod(m, S); // second half
    expect(() => nextPeriod(m, S)).toThrow(/not level/i);
  });

  it("skips extra time entirely in a format that goes straight to penalties", () => {
    const rules = { ...FOOTBALL_RULES, extraTime: false };
    const m = nextPeriod(nextPeriod(live(rules), S), S);
    expect(periodKind(m.rules, m.period)).toBe("shootout");
  });

  it("refuses a rules change that is too short for the period being played", () => {
    const m = nextPeriod(nextPeriod(live(), S), S); // extra time
    expect(() => changeFootballRules(m, S, { ...FOOTBALL_RULES, extraTime: false, penaltyShootout: false })).toThrow(
      /too short/i,
    );
  });
});

describe("adding extra time and penalties to a match already running", () => {
  const leagueRules = { ...FOOTBALL_RULES, extraTime: false, penaltyShootout: false };

  it("adds extra time to a level match that was not set up for it", () => {
    let m = nextPeriod(live(leagueRules), S);
    expect(m.rules.extraTime).toBe(false);
    m = addExtraTime(m, S);
    expect(m.rules.extraTime).toBe(true);
    expect(nextPeriod(m, S).period).toBe(3);
  });

  it("adds a shootout to a level match that was not set up for it", () => {
    const m = addPenaltyShootout(nextPeriod(live(leagueRules), S), S);
    expect(m.rules.penaltyShootout).toBe(true);
  });

  it("refuses either when the sides are not level, because they exist only to separate them", () => {
    let m = recordGoal(live(leagueRules), S, { side: "A" }).match;
    m = nextPeriod(m, S);
    expect(() => addExtraTime(m, S)).toThrow(/not level/i);
    expect(() => addPenaltyShootout(m, S)).toThrow(/not level/i);
  });

  it("refuses to add what the match already plays", () => {
    const m = nextPeriod(live(), S);
    expect(() => addExtraTime(m, S)).toThrow(/already plays extra time/i);
    expect(() => addPenaltyShootout(m, S)).toThrow(/already plays penalties/i);
  });

  it("goes straight to penalties, skipping extra time the rules do allow", () => {
    const m = goToPenalties(nextPeriod(live(), S), S);
    expect(periodKind(m.rules, m.period)).toBe("shootout");
  });

  it("refuses to go to penalties before normal time is over", () => {
    expect(() => goToPenalties(live(), S)).toThrow(/not over yet/i);
  });

  it("turns penalties on for a match that had them off when sent straight to them", () => {
    const m = goToPenalties(nextPeriod(live(leagueRules), S), S);
    expect(m.rules.penaltyShootout).toBe(true);
    expect(periodKind(m.rules, m.period)).toBe("shootout");
  });
});

describe("the shootout", () => {
  const atPens = () => goToPenalties(nextPeriod(live(), S), S);

  it("alternates sides when none is given", () => {
    let m = recordShootoutKick(atPens(), S, { scored: true });
    expect(m.events[0]).toMatchObject({ side: "A" });
    m = recordShootoutKick(m, S, { scored: true });
    expect(m.events[1]).toMatchObject({ side: "B" });
  });

  it("refuses kicks before the shootout starts", () => {
    expect(() => recordShootoutKick(live(), S, { scored: true })).toThrow(/has not started/i);
  });

  it("refuses kicks once it is decided", () => {
    let m = atPens();
    for (const [side, scored] of [["A", true], ["B", false], ["A", true], ["B", false], ["A", true], ["B", false]] as const) {
      m = recordShootoutKick(m, S, { scored, side });
    }
    expect(footballState(m).shootoutWinner).toBe("A");
    expect(() => recordShootoutKick(m, S, { scored: true, side: "B" })).toThrow(/already decided/i);
  });
});

describe("undo, closing and re-opening", () => {
  it("undoes the last event when the id matches", () => {
    const m = recordGoal(live(), S, { side: "A" }).match;
    expect(footballState(undoLastFootball(m, m.events.at(-1)!.id, S)).score.A).toBe(0);
  });

  it("refuses when the log has moved on", () => {
    let m = recordGoal(live(), S, { side: "A" }).match;
    const first = m.events[0].id;
    m = recordGoal(m, S, { side: "A" }).match;
    expect(() => undoLastFootball(m, first, S)).toThrow(/log has changed/i);
  });

  it("undoes a card and brings a sent-off player back", () => {
    const base = live();
    const p = base.sides.A.players[4].id;
    let m = recordCard(base, S, { side: "A", playerId: p, colour: "red" });
    expect(footballState(m).sides.A.onPitch).toHaveLength(10);
    m = undoLastFootball(m, m.events.at(-1)!.id, S);
    expect(footballState(m).sides.A.onPitch).toHaveLength(11);
  });

  it("stops the clock when the match closes", () => {
    const m = closeFootballMatch(live(), S);
    expect(m.clock!.at(-1)).toMatchObject({ action: "pause" });
  });

  it("lets only the organiser re-open", () => {
    const closed = closeFootballMatch(live(), S);
    expect(() => reopenFootballMatch(closed, STRANGER)).toThrow(/organiser/i);
    expect(reopenFootballMatch(closed, S).status).toBe("live");
  });

  it("toggles the clock both ways", () => {
    const paused = toggleFootballClock(live(), S);
    expect(paused.clock!.at(-1)!.action).toBe("pause");
    expect(toggleFootballClock(paused, S).clock!.at(-1)!.action).toBe("start");
  });
});
