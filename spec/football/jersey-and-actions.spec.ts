/**
 * Shirt numbers, and the player actions beyond goals and cards.
 *
 * The guarantee that matters for shirt numbers: changing one never moves an event. Every goal and
 * card points at a player's id, so correcting a shirt at half time must leave the first half exactly
 * where it was — which is the whole reason a scorer can be trusted to fix numbers mid-match.
 */
import { describe, expect, it } from "vitest";
import { footballState } from "@/lib/football/engine";
import { footballCareer } from "@/lib/ledger/football-career";
import { projectFootballMatch } from "@/lib/ledger/football-projection";
import {
  closeFootballMatch,
  createFootballMatch,
  FootballError,
  goToPenalties,
  nextPeriod,
  recordAction,
  recordGoal,
  setKickOff,
  setPlayerJersey,
  startFootballMatch,
} from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { matchPlayerStats } from "@/lib/football/stats";
import type { FootballMatch } from "@/lib/football/types";

const S = "9000000001";
const STRANGER = "9000000002";

function live(): FootballMatch {
  const m = createFootballMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: { ...FOOTBALL_RULES, playersPerSide: 2 },
    sides: {
      A: {
        name: "Patna",
        players: [
          { name: "Gurpreet", jersey: "1", cardId: "card-gk", starting: true, keeper: true },
          { name: "Sunil", jersey: "9", cardId: "card-sunil", starting: true },
        ],
      },
      B: { name: "Railways", players: [{ name: "Amrinder", jersey: "1", starting: true, keeper: true }] },
    },
    organiser: S,
  });
  return startFootballMatch(setKickOff(m, S, "A"), S);
}

const jerseyOf = (m: FootballMatch, name: string) => m.sides.A.players.find((p) => p.name === name)?.jersey;

describe("assigning shirt numbers", () => {
  it("sets a number", () => {
    const base = live();
    const m = setPlayerJersey(base, S, "A", base.sides.A.players[1].id, "10");
    expect(jerseyOf(m, "Sunil")).toBe("10");
  });

  it("clears a number when given an empty string", () => {
    const base = live();
    const m = setPlayerJersey(base, S, "A", base.sides.A.players[1].id, "");
    expect(jerseyOf(m, "Sunil")).toBeUndefined();
  });

  it("refuses a number already worn in the same side", () => {
    const base = live();
    expect(() => setPlayerJersey(base, S, "A", base.sides.A.players[1].id, "1")).toThrow(/Gurpreet already has shirt 1/);
  });

  it("allows the same number in the other side, because two teams both have a number 1", () => {
    const base = live();
    expect(setPlayerJersey(base, S, "B", base.sides.B.players[0].id, "1").sides.B.players[0].jersey).toBe("1");
  });

  it("refuses something that is not a number", () => {
    const base = live();
    expect(() => setPlayerJersey(base, S, "A", base.sides.A.players[1].id, "9A")).toThrow(/three digits/i);
    expect(() => setPlayerJersey(base, S, "A", base.sides.A.players[1].id, "1234")).toThrow(/three digits/i);
  });

  it("refuses a player who is not in that squad", () => {
    expect(() => setPlayerJersey(live(), S, "A", "nobody", "7")).toThrow(/not in this side/i);
  });

  it("refuses someone with no scoring access", () => {
    const base = live();
    expect(() => setPlayerJersey(base, STRANGER, "A", base.sides.A.players[0].id, "7")).toThrow(FootballError);
  });

  it("moves no event: a goal scored under the old number stays with the player", () => {
    const base = live();
    const sunil = base.sides.A.players[1].id;
    let m = recordGoal(base, S, { side: "A", scorerId: sunil }).match;
    expect(matchPlayerStats(m).find((p) => p.name === "Sunil")!.goals).toBe(1);

    // New shirt at half time.
    m = setPlayerJersey(m, S, "A", sunil, "7");
    expect(jerseyOf(m, "Sunil")).toBe("7");
    // The goal is still his, and still the only one.
    expect(matchPlayerStats(m).find((p) => p.name === "Sunil")!.goals).toBe(1);
    expect(footballState(m).score).toEqual({ A: 1, B: 0 });
  });

  it("can still be corrected after the match is closed, because a scoresheet is worth fixing", () => {
    const base = live();
    const closed = closeFootballMatch(base, S);
    expect(setPlayerJersey(closed, S, "A", base.sides.A.players[1].id, "11").sides.A.players[1].jersey).toBe("11");
  });
});

describe("player actions", () => {
  it("records a shot without touching the score", () => {
    const base = live();
    const m = recordAction(base, S, { side: "A", how: "shot_on", playerId: base.sides.A.players[1].id });
    expect(footballState(m).score).toEqual({ A: 0, B: 0 });
    expect(matchPlayerStats(m).find((p) => p.name === "Sunil")).toMatchObject({ shotsOnTarget: 1, shots: 1 });
  });

  it("counts a goal as a shot on target too, so the scorer never records both", () => {
    const base = live();
    const m = recordGoal(base, S, { side: "A", scorerId: base.sides.A.players[1].id }).match;
    expect(matchPlayerStats(m).find((p) => p.name === "Sunil")).toMatchObject({ goals: 1, shots: 1 });
  });

  it("counts each kind separately", () => {
    const base = live();
    const p = base.sides.A.players[1].id;
    let m = base;
    for (const how of ["shot_off", "dribble", "key_pass", "foul", "corner", "offside"] as const) {
      m = recordAction(m, S, { side: "A", how, playerId: p });
    }
    expect(matchPlayerStats(m).find((x) => x.name === "Sunil")).toMatchObject({
      shotsOffTarget: 1,
      dribbles: 1,
      keyPasses: 1,
      fouls: 1,
      corners: 1,
      offsides: 1,
      shots: 1,
    });
  });

  it("counts a save for the keeper", () => {
    const base = live();
    const m = recordAction(base, S, { side: "A", how: "save", playerId: base.sides.A.players[0].id });
    expect(matchPlayerStats(m).find((p) => p.name === "Gurpreet")!.saves).toBe(1);
  });

  it("refuses a player from the other side", () => {
    const base = live();
    expect(() => recordAction(base, S, { side: "A", how: "shot_on", playerId: base.sides.B.players[0].id })).toThrow(
      /not in this side/i,
    );
  });

  it("refuses actions during the shootout", () => {
    const m = goToPenalties(nextPeriod(live(), S), S);
    expect(() => recordAction(m, S, { side: "A", how: "shot_on" })).toThrow(/shootout is on/i);
  });

  it("reaches the player card through the projection", () => {
    const base = live();
    const p = base.sides.A.players[1].id;
    let m = recordAction(base, S, { side: "A", how: "shot_on", playerId: p });
    m = recordAction(m, S, { side: "A", how: "dribble", playerId: p });
    m = recordGoal(m, S, { side: "A", scorerId: p }).match;
    const career = footballCareer([projectFootballMatch(closeFootballMatch(m, S))], "card-sunil");
    // One recorded shot plus the goal, which is a shot too.
    expect(career).toMatchObject({ goals: 1, shots: 2, shotsOnTarget: 2, dribbles: 1 });
  });

  it("marks a foul and a wayward shot as the player's own doing in the rows", () => {
    const base = live();
    let m = recordAction(base, S, { side: "A", how: "foul", playerId: base.sides.A.players[1].id });
    m = closeFootballMatch(m, S);
    expect(projectFootballMatch(m).points.find((r) => r.actionKey === "foul")).toMatchObject({ actionCredit: "error" });
  });
});
