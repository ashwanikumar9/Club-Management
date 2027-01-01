/**
 * How a football result is written.
 *
 * The case this file exists for: a match won on penalties. The score is a draw and stays a draw —
 * that is the actual rule — so the result has to carry the shootout in brackets after it, or a reader
 * of "2–2" has no way to know who went through.
 */
import { describe, expect, it } from "vitest";
import { footballState } from "@/lib/football/engine";
import { footballFullTime, footballResult } from "@/lib/football/result";
import {
  closeFootballMatch,
  createFootballMatch,
  goToPenalties,
  nextPeriod,
  recordGoal,
  recordShootoutKick,
  setKickOff,
  startFootballMatch,
} from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import type { FootballMatch } from "@/lib/football/types";

const S = "9000000001";

function live(rules = FOOTBALL_RULES): FootballMatch {
  const m = createFootballMatch({
    title: "",
    venue: "",
    livestreamUrl: "",
    rules,
    sides: {
      A: { name: "Patna Pirates", players: [{ name: "Gurpreet", keeper: true }, { name: "Sunil" }] },
      B: { name: "Railways", players: [{ name: "Amrinder", keeper: true }, { name: "Chhetri" }] },
    },
    organiser: S,
  });
  return startFootballMatch(setKickOff(m, S, "A"), S);
}

const result = (m: FootballMatch) => footballResult(m, footballState(m));
const fullTime = (m: FootballMatch) => footballFullTime(m, footballState(m));

describe("a result decided on goals", () => {
  it("is just the score", () => {
    const m = closeFootballMatch(recordGoal(live(), S, { side: "A" }).match, S);
    expect(result(m)).toMatchObject({ score: "1–0", decidedBy: null, text: "1–0", onPenalties: false });
    expect(fullTime(m)).toBe("Full time. Patna Pirates win 1–0.");
  });

  it("names a draw as a draw", () => {
    let m = recordGoal(live(), S, { side: "A" }).match;
    m = recordGoal(m, S, { side: "B" }).match;
    m = closeFootballMatch(m, S);
    expect(result(m).text).toBe("1–1");
    expect(result(m).progressed).toBeNull();
    expect(fullTime(m)).toBe("Full time. 1–1, a draw.");
  });
});

describe("a result decided on penalties", () => {
  /** Level at full time, straight to penalties, A wins the shootout 3–1. */
  function shootout(): FootballMatch {
    let m = recordGoal(live(), S, { side: "A" }).match;
    m = recordGoal(m, S, { side: "B" }).match;
    m = nextPeriod(m, S); // into the second half
    m = goToPenalties(m, S);
    // Eight kicks, not six: 3–1 after three each does not decide a shootout, because the trailing
    // side can still catch up with the kicks it has left. It is settled on A's fourth.
    for (const [side, scored] of [
      ["A", true],
      ["B", true],
      ["A", true],
      ["B", false],
      ["A", false],
      ["B", false],
      ["A", true],
      ["B", false],
    ] as const) {
      m = recordShootoutKick(m, S, { scored, side });
    }
    return closeFootballMatch(m, S);
  }

  it("keeps the score as the score and puts the shootout in brackets", () => {
    const m = shootout();
    expect(result(m).score).toBe("1–1");
    expect(result(m).text).toBe("1–1 (Patna Pirates won 3–1 on penalties)");
  });

  it("names the side that went through, which is not the side that won on goals", () => {
    const m = shootout();
    expect(result(m)).toMatchObject({ progressed: "A", onPenalties: true });
    // Nobody won on goals: that is the point.
    expect(footballState(m).leader).toBeNull();
  });

  it("says so at full time", () => {
    expect(fullTime(shootout())).toBe("Full time, and it is settled on penalties. 1–1 (Patna Pirates won 3–1 on penalties).");
  });

  it("writes the shootout score the winner's way round", () => {
    // B wins this one, so it must read "Railways won 3–1", not "1–3".
    let m = recordGoal(live(), S, { side: "A" }).match;
    m = recordGoal(m, S, { side: "B" }).match;
    m = nextPeriod(m, S);
    m = goToPenalties(m, S);
    for (const [side, scored] of [
      ["A", true],
      ["B", true],
      ["A", false],
      ["B", true],
      ["A", false],
      ["B", true],
      ["A", false],
    ] as const) {
      m = recordShootoutKick(m, S, { scored, side });
    }
    const closed = closeFootballMatch(m, S);
    expect(result(closed).text).toBe("1–1 (Railways won 3–1 on penalties)");
  });

  it("works from a goalless draw too", () => {
    let m = nextPeriod(live(), S);
    m = goToPenalties(m, S);
    for (const [side, scored] of [
      ["A", true],
      ["B", false],
      ["A", true],
      ["B", false],
      ["A", true],
      ["B", false],
    ] as const) {
      m = recordShootoutKick(m, S, { scored, side });
    }
    expect(result(closeFootballMatch(m, S)).text).toBe("0–0 (Patna Pirates won 3–0 on penalties)");
  });
});

describe("a result decided in extra time", () => {
  it("marks it as after extra time", () => {
    let m = recordGoal(live(), S, { side: "A" }).match;
    m = recordGoal(m, S, { side: "B" }).match;
    m = nextPeriod(m, S); // second half
    m = nextPeriod(m, S); // extra time, first half
    m = recordGoal(m, S, { side: "A" }).match;
    const closed = closeFootballMatch(m, S);
    expect(result(closed)).toMatchObject({ afterExtraTime: true, text: "2–1 (after extra time)" });
    expect(fullTime(closed)).toBe("Full time after extra time. Patna Pirates win 2–1.");
  });
});

describe("a result with no football in it", () => {
  it("reports a forfeit as a forfeit", () => {
    const m = closeFootballMatch(live(), S, { type: "forfeit", winner: "B" });
    expect(result(m).text).toBe("Railways win by walkover");
    expect(result(m).progressed).toBe("B");
  });

  it("reports an abandoned match with the score it reached", () => {
    const m = closeFootballMatch(recordGoal(live(), S, { side: "A" }).match, S, { type: "abandoned" });
    expect(result(m).text).toBe("1–0 (abandoned)");
    expect(fullTime(m)).toBe("Match abandoned at 1–0.");
  });

  it("reports no result", () => {
    const m = closeFootballMatch(live(), S, { type: "no_result" });
    expect(result(m).text).toBe("No result");
  });
});
