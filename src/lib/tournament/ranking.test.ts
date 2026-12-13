import { describe, expect, it } from "vitest";
import { rankGroup, type GroupResult } from "./ranking";

const POINTS = { win: 2, loss: 0 };

/** A best-of-5 style result: `sets` like "3-1", points per side optional. */
function res(a: string, b: string, sets: string, opts: Partial<GroupResult> = {}): GroupResult {
  const [x, y] = sets.split("-").map(Number);
  return {
    a,
    b,
    winner: x > y ? "A" : "B",
    score: { A: x, B: y },
    games: { A: x, B: y },
    points: { A: x * 11, B: y * 11 },
    team: false,
    setsToWin: 3,
    setPoints: 25,
    ...opts,
  };
}

const order = (rows: { entryId: string }[]) => rows.map((r) => r.entryId).join("");

describe("BWF ranking (GCR 16)", () => {
  it("ranks by matches won, two level by head-to-head", () => {
    const results = [res("A", "B", "0-2"), res("A", "C", "2-0"), res("B", "C", "0-2"), res("A", "D", "2-0"), res("B", "D", "2-0"), res("C", "D", "0-2")];
    // A 2 wins, B 2 wins (beat A), C 1, D 1 (beat C)
    const rows = rankGroup(["A", "B", "C", "D"], results, POINTS, "bwf");
    expect(order(rows)).toBe("BADC");
    expect(rows[0].points).toBe(2);
  });

  it("separates three level players by game difference", () => {
    const results = [res("A", "B", "2-0"), res("B", "C", "2-1"), res("C", "A", "2-1")];
    // One win each. Games: A 3-2 (+1), C 3-3 (0), B 2-3 (-1).
    expect(order(rankGroup(["A", "B", "C"], results, POINTS, "bwf"))).toBe("ACB");
  });

  it("deletes every result of a player who retires and ranks them last", () => {
    const results = [res("A", "B", "2-0"), res("C", "A", "1-0", { kind: "retired" }), res("B", "C", "2-0")];
    // A retired against C: A's results (including the win over B) are deleted.
    const rows = rankGroup(["A", "B", "C"], results, POINTS, "bwf");
    expect(order(rows)).toBe("BCA");
    expect(rows[2].withdrawn).toBe(true);
    expect(rows[0].played).toBe(1);
  });
});

describe("ITTF ranking (3.7.5)", () => {
  it("gives 2 for a win, 1 for a played loss and 0 for a walkover", () => {
    const rows = rankGroup(["A", "B", "C"], [res("A", "B", "3-1"), res("A", "C", "0-0", { winner: "A", kind: "walkover" })], POINTS, "ittf");
    const byId = Object.fromEntries(rows.map((r) => [r.entryId, r.points]));
    expect(byId).toEqual({ A: 4, B: 1, C: 0 });
  });

  it("separates level players using only the matches between them", () => {
    const results = [
      res("A", "B", "3-0"),
      res("B", "C", "3-0"),
      res("C", "A", "3-2"),
      // Everyone beats D; C wins big, which would help C on whole-group ratios but must not count.
      res("A", "D", "3-2"),
      res("B", "D", "3-2"),
      res("C", "D", "3-0", { points: { A: 33, B: 0 } }),
    ];
    // Among A, B, C: games A 5-3, B 3-3, C 3-5.
    expect(order(rankGroup(["A", "B", "C", "D"], results, POINTS, "ittf"))).toBe("ABCD");
  });
});

describe("FIVB ranking", () => {
  it("awards 3/0 for 3-0 or 3-1 and 2/1 for 3-2", () => {
    const rows = rankGroup(["A", "B", "C"], [res("A", "B", "3-2"), res("C", "B", "3-1")], POINTS, "fivb");
    const byId = Object.fromEntries(rows.map((r) => [r.entryId, r.points]));
    expect(byId).toEqual({ A: 2, B: 1, C: 3 });
    expect(order(rows)).toBe("CAB");
  });

  it("ranks by wins before match points", () => {
    const results = [res("A", "B", "3-2"), res("A", "C", "3-2"), res("B", "C", "3-0"), res("C", "D", "3-0"), res("B", "D", "3-0"), res("D", "A", "3-0")];
    // A: 2 wins, 4 pts; B: 2 wins, 7 pts; C: 1 win; D: 1 win
    expect(order(rankGroup(["A", "B", "C", "D"], results, POINTS, "fivb")).slice(0, 2)).toBe("BA");
  });

  it("records a forfeit as 3-0 with 25-0 sets", () => {
    const [row] = rankGroup(["A", "B"], [res("A", "B", "0-0", { winner: "A", kind: "walkover", points: { A: 0, B: 0 } })], POINTS, "fivb");
    expect(row).toMatchObject({ entryId: "A", points: 3, setsFor: 3, setsAgainst: 0, pointsFor: 75 });
  });
});

describe("Custom ranking", () => {
  it("uses the organiser's points and head-to-head for two level entries", () => {
    const results = [res("A", "B", "0-3"), res("A", "C", "3-0"), res("B", "C", "0-3")];
    const rows = rankGroup(["A", "B", "C"], results, { win: 3, loss: 1 }, "custom");
    expect(rows.every((r) => r.points === 4)).toBe(true);
  });
});

/**
 * Draws, and the football table.
 *
 * Until football arrived, nothing in a group table could be drawn, so a draw was counted as a loss
 * by `tally` and — worse — dropped from the table entirely by `groupResults`. Kabaddi and kho-kho
 * could already draw, so both were live bugs rather than theoretical ones. These tests pin the
 * behaviour down.
 */
function football(a: string, b: string, goals: string): GroupResult {
  const [x, y] = goals.split("-").map(Number);
  const winner = x === y ? null : x > y ? "A" : "B";
  return {
    a,
    b,
    winner,
    // Football has no sets: score and games are 1 for a winner, so the column reads as matches won.
    score: { A: winner === "A" ? 1 : 0, B: winner === "B" ? 1 : 0 },
    games: { A: winner === "A" ? 1 : 0, B: winner === "B" ? 1 : 0 },
    // Goals ride in `points`, which is what makes goal difference available to the ranking.
    points: { A: x, B: y },
    team: false,
    setsToWin: 1,
    setPoints: 0,
  };
}

const FOOTBALL_POINTS = { win: 3, draw: 1, loss: 0 };

describe("draws in a group table", () => {
  it("counts a draw as drawn, not as a loss", () => {
    const rows = rankGroup(["A", "B"], [football("A", "B", "1-1")], FOOTBALL_POINTS, "football");
    const a = rows.find((r) => r.entryId === "A")!;
    expect(a).toMatchObject({ played: 1, won: 0, drawn: 1, lost: 0, points: 1 });
  });

  it("gives both sides a point for a draw and three for a win", () => {
    const results = [football("A", "B", "1-1"), football("A", "C", "2-0")];
    const rows = rankGroup(["A", "B", "C"], results, FOOTBALL_POINTS, "football");
    expect(rows.find((r) => r.entryId === "A")!.points).toBe(4);
    expect(rows.find((r) => r.entryId === "B")!.points).toBe(1);
    expect(rows.find((r) => r.entryId === "C")!.points).toBe(0);
  });

  it("defaults a draw to one point when the tournament stored no value for it", () => {
    // Every tournament created before football existed has no `draw` in its points config.
    const rows = rankGroup(["A", "B"], [football("A", "B", "0-0")], { win: 3, loss: 0 }, "football");
    expect(rows.find((r) => r.entryId === "A")!.points).toBe(1);
  });

  it("honours an organiser who scores a draw differently", () => {
    const rows = rankGroup(["A", "B"], [football("A", "B", "0-0")], { win: 3, draw: 2, loss: 0 }, "football");
    expect(rows.find((r) => r.entryId === "A")!.points).toBe(2);
  });

  it("counts a draw under custom points too, which kabaddi and kho-kho use", () => {
    const rows = rankGroup(["A", "B"], [football("A", "B", "1-1")], { win: 2, draw: 1, loss: 0 }, "custom");
    expect(rows.find((r) => r.entryId === "A")!).toMatchObject({ drawn: 1, lost: 0, points: 1 });
  });

  it("leaves drawn at zero for a sport that cannot draw", () => {
    const rows = rankGroup(["A", "B"], [res("A", "B", "2-0")], POINTS, "bwf");
    expect(rows.every((r) => r.drawn === 0)).toBe(true);
  });
});

describe("football ranking", () => {
  it("separates level sides on goal difference", () => {
    // A and B each win one and draw one, so both have four points; A won its by more.
    const results = [football("A", "B", "1-1"), football("A", "C", "4-0"), football("B", "C", "1-0")];
    const rows = rankGroup(["A", "B", "C"], results, FOOTBALL_POINTS, "football");
    const a = rows.find((r) => r.entryId === "A")!;
    const b = rows.find((r) => r.entryId === "B")!;
    expect([a.points, b.points]).toEqual([4, 4]);
    expect(a.pointsFor - a.pointsAgainst).toBe(4);
    expect(b.pointsFor - b.pointsAgainst).toBe(1);
    expect(order(rows)).toBe("ABC");
  });

  it("separates equal goal difference on goals scored", () => {
    const results = [football("A", "C", "3-1"), football("B", "C", "2-0")];
    const rows = rankGroup(["A", "B", "C"], results, FOOTBALL_POINTS, "football");
    // A and B both +2 on three points; A scored more.
    expect(order(rows)).toBe("ABC");
  });

  it("falls to the match between them when two sides are level on everything", () => {
    const results = [football("A", "B", "2-1"), football("A", "C", "1-1"), football("B", "C", "1-1")];
    const rows = rankGroup(["A", "B", "C"], results, FOOTBALL_POINTS, "football");
    expect(rows[0].entryId).toBe("A");
  });

  it("puts a winless side with draws above a side with none", () => {
    const results = [football("A", "B", "0-0"), football("A", "C", "0-0"), football("B", "C", "0-0")];
    const rows = rankGroup(["A", "B", "C"], results, FOOTBALL_POINTS, "football");
    expect(rows.every((r) => r.points === 2 && r.drawn === 2 && r.lost === 0)).toBe(true);
  });
});
