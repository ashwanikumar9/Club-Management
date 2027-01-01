/**
 * The football summary: the match reduced to what changed it.
 *
 * The bug this guards against is the one that already bit the commentary: reading the final card
 * state while walking the events, so the first yellow gets announced as the sending-off. A summary
 * walk has to count forwards.
 */
import { describe, expect, it } from "vitest";
import { footballState } from "@/lib/football/engine";
import {
  closeFootballMatch,
  createFootballMatch,
  nextPeriod,
  recordCard,
  recordGoal,
  recordSubstitution,
  setKickOff,
  startFootballMatch,
} from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { footballAwards, footballPeriodScores, footballSummaryEvents } from "@/lib/football/summary";
import type { FootballMatch } from "@/lib/football/types";

const S = "9000000001";

function live(): FootballMatch {
  const m = createFootballMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules: { ...FOOTBALL_RULES, playersPerSide: 2, halves: 2 },
    sides: {
      A: {
        name: "Patna",
        players: [
          { name: "Gurpreet", jersey: "1", starting: true, keeper: true },
          { name: "Sunil", jersey: "9", starting: true },
          { name: "Manvir", jersey: "7" },
        ],
      },
      B: { name: "Railways", players: [{ name: "Amrinder", jersey: "1", starting: true, keeper: true }] },
    },
    organiser: S,
  });
  return startFootballMatch(setKickOff(m, S, "A"), S);
}

const idOf = (m: FootballMatch, name: string) =>
  [...m.sides.A.players, ...m.sides.B.players].find((p) => p.name === name)!.id;

describe("summary events", () => {
  it("is empty before anything happens", () => {
    expect(footballSummaryEvents(live())).toEqual([]);
  });

  it("names the scorer and the assist, and carries the score after", () => {
    const base = live();
    const m = recordGoal(base, S, { side: "A", scorerId: idOf(base, "Sunil"), assistId: idOf(base, "Gurpreet") }).match;
    const [goal] = footballSummaryEvents(m);
    expect(goal.text).toBe("Sunil scores for Patna, set up by Gurpreet.");
    expect(goal.score).toBe("1–0");
    expect(goal.mark).toBe("goal");
    expect(goal.big).toBe(true);
  });

  it("marks a penalty and an own goal in the line rather than leaving them to look alike", () => {
    const base = live();
    let m = recordGoal(base, S, { side: "A", how: "penalty", scorerId: idOf(base, "Sunil") }).match;
    m = recordGoal(m, S, { side: "A", how: "own_goal", scorerId: idOf(base, "Amrinder") }).match;
    const lines = footballSummaryEvents(m);
    expect(lines[0].text).toContain("from the penalty spot");
    // The own goal says which side it counts for, because the scorer is on the other one.
    expect(lines[1].text).toContain("their own net");
    expect(lines[1].text).toContain("counts for Patna");
    // Both counted for Patna, which is what an own goal means.
    expect(lines[1].score).toBe("2–0");
  });

  it("calls the SECOND yellow the sending-off, not the first", () => {
    const base = live();
    const sunil = idOf(base, "Sunil");
    let m = recordCard(base, S, { side: "A", colour: "yellow", playerId: sunil });
    m = recordCard(m, S, { side: "A", colour: "yellow", playerId: sunil });
    const lines = footballSummaryEvents(m);
    expect(lines[0].text).toBe("Sunil is booked.");
    expect(lines[0].mark).toBe("yellow");
    expect(lines[1].text).toContain("second yellow");
    expect(lines[1].mark).toBe("red");
    expect(lines[1].big).toBe(true);
  });

  it("records a substitution both ways round", () => {
    const base = live();
    const m = recordSubstitution(base, S, { side: "A", offId: idOf(base, "Sunil"), onId: idOf(base, "Manvir") });
    const [sub] = footballSummaryEvents(m);
    expect(sub.text).toBe("Patna change: Manvir on, Sunil off.");
    expect(sub.mark).toBe("sub");
    expect(sub.big).toBe(false);
  });

  it("leaves shootout kicks out: they belong to the shootout, not the minute-by-minute", () => {
    const base = live();
    const m = recordGoal(base, S, { side: "A", scorerId: idOf(base, "Sunil") }).match;
    expect(footballSummaryEvents(m)).toHaveLength(1);
  });
});

describe("period scores", () => {
  it("says nothing about a half still being played", () => {
    const base = live();
    const m = recordGoal(base, S, { side: "A" }).match;
    expect(footballPeriodScores(m)).toEqual([]);
  });

  it("records the score at the end of each half that is over", () => {
    const base = live();
    let m = recordGoal(base, S, { side: "A" }).match;
    m = nextPeriod(m, S);
    expect(footballPeriodScores(m)).toEqual([{ label: "End of first half", score: "1–0" }]);

    m = recordGoal(m, S, { side: "B" }).match;
    m = closeFootballMatch(m, S);
    expect(footballPeriodScores(m)).toEqual([
      { label: "End of first half", score: "1–0" },
      { label: "End of second half", score: "1–1" },
    ]);
  });
});

describe("awards", () => {
  it("names nobody when nobody did anything", () => {
    const m = live();
    expect(footballAwards(m, footballState(m))).toEqual([]);
  });

  it("calls three goals a hat-trick rather than a top scorer", () => {
    const base = live();
    let m = base;
    for (let i = 0; i < 3; i++) m = recordGoal(m, S, { side: "A", scorerId: idOf(base, "Sunil") }).match;
    const awards = footballAwards(m, footballState(m));
    expect(awards[0]).toEqual({ label: "Hat-trick", value: "Sunil — 3 goals" });
  });

  it("lists a sending-off", () => {
    const base = live();
    const m = recordCard(base, S, { side: "A", colour: "red", playerId: idOf(base, "Sunil") });
    expect(footballAwards(m, footballState(m))).toContainEqual({ label: "Sent off", value: "Sunil" });
  });
});
