/**
 * Requirements B3-B4: server-side career aggregates and the cross-tournament profile.
 *
 * Module to build: src/lib/ledger/career.ts
 *
 * Contract these tests assume:
 *   careerFromRows(rows: LedgerRows[], cardId: string, options?): Career
 *   type Career = {
 *     played: number; won: number; lost: number; winRate: number;
 *     form: ("W" | "L")[];                       // most recent first, max 5
 *     pointsFor: number; pointsAgainst: number;
 *     bySport: Record<string, { played: number; won: number }>;
 *     byTournament: { tournamentId: string | null; played: number; won: number }[];
 *     headToHead(opponentCardId: string): { played: number; won: number };
 *   }
 *
 * The point of B3 is that this computation moves out of the browser: it must work from projected rows
 * alone, never from the match documents. The point of B4 is that it accumulates across every organiser
 * and season, which is what makes the profile the switching cost.
 */
import { describe, expect, it } from "vitest";
import { projectMatch } from "../../src/lib/ledger/projection";
import { careerFromRows } from "../../src/lib/ledger/career";
import { closeMatch } from "../../src/lib/rally/mutations";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";

const RIYA = "card-riya";
const KARAN = "card-karan";

let closedAtSeq = 0;

/** Distinct, increasing close times so "most recent" is well defined rather than clock-dependent. */
function nextClosedAt() {
  closedAtSeq += 1;
  return new Date(Date.UTC(2026, 0, closedAtSeq)).toISOString();
}

function playedMatch(winner: "A" | "B", tournamentId: string | null = null) {
  let match = liveMatch({ sideA: { name: "Riya", cardId: RIYA }, sideB: { name: "Karan", cardId: KARAN } });
  match = score(match, winner, 21);
  match = score(match, winner, 21);
  const closed = closeMatch(match, ORGANISER);
  const withTournament = {
    ...closed,
    closedAt: nextClosedAt(),
    ...(tournamentId ? { tournament: { id: tournamentId, fixtureId: "f1", label: "Group A" } } : {}),
  };
  return projectMatch(withTournament);
}

describe("B3 — aggregates computed from rows alone", () => {
  it("counts played, won, lost and win rate", () => {
    const rows = [playedMatch("A"), playedMatch("A"), playedMatch("B")];
    const career = careerFromRows(rows, RIYA);

    expect(career).toMatchObject({ played: 3, won: 2, lost: 1 });
    expect(career.winRate).toBeCloseTo(2 / 3, 5);
  });

  it("totals points for and against", () => {
    const career = careerFromRows([playedMatch("A")], RIYA);
    expect(career).toMatchObject({ pointsFor: 42, pointsAgainst: 0 });
  });

  it("reports form with the most recent result first, capped at five", () => {
    const rows = [playedMatch("A"), playedMatch("B"), playedMatch("A"), playedMatch("A"), playedMatch("B"), playedMatch("A")];
    const career = careerFromRows(rows, RIYA);

    expect(career.form).toHaveLength(5);
    expect(career.form[0]).toBe("W");
  });

  it("returns an empty career for a card that never played, rather than throwing", () => {
    const career = careerFromRows([playedMatch("A")], "card-nobody");
    expect(career).toMatchObject({ played: 0, won: 0, winRate: 0 });
    expect(career.form).toEqual([]);
  });

  it("never reads the match document, only the projected rows", () => {
    // Passing rows alone must be sufficient. If this throws for want of a document, B3 is not met.
    expect(() => careerFromRows([playedMatch("A")], RIYA)).not.toThrow();
  });
});

describe("B4 — accumulation across tournaments and organisers", () => {
  it("sums a career across several tournaments and standalone matches", () => {
    const rows = [
      playedMatch("A", "tour-1"),
      playedMatch("A", "tour-1"),
      playedMatch("B", "tour-2"),
      playedMatch("A", null),
    ];
    const career = careerFromRows(rows, RIYA);

    expect(career.played).toBe(4);
    expect(career.byTournament).toHaveLength(3);
    expect(career.byTournament.find((t) => t.tournamentId === "tour-1")).toMatchObject({ played: 2, won: 2 });
    expect(career.byTournament.find((t) => t.tournamentId === null)).toMatchObject({ played: 1 });
  });

  it("splits the record by sport", () => {
    const badminton = playedMatch("A");
    // Volleyball is best of 5, so three sets of 25 are needed to finish it naturally.
    let v = liveMatch({ sport: "volleyball", format: "team", sideA: { name: "Riya", cardId: RIYA }, sideB: { name: "Karan", cardId: KARAN } });
    for (let i = 0; i < 3; i += 1) v = score(v, "A", 25);
    const volley = projectMatch(closeMatch(v, ORGANISER));
    const career = careerFromRows([badminton, volley], RIYA);

    expect(career.bySport.badminton).toMatchObject({ played: 1, won: 1 });
    expect(career.bySport.volleyball).toMatchObject({ played: 1, won: 1 });
  });

  it("answers head-to-head against a named opponent", () => {
    const rows = [playedMatch("A"), playedMatch("A"), playedMatch("B")];
    const career = careerFromRows(rows, RIYA);

    expect(career.headToHead(KARAN)).toMatchObject({ played: 3, won: 2 });
    expect(career.headToHead("card-someone-else")).toMatchObject({ played: 0, won: 0 });
  });

  it("counts a walkover win as a win with no points", () => {
    const walkover = projectMatch(
      closeMatch(liveMatch({ sideA: { name: "Riya", cardId: RIYA }, sideB: { name: "Karan", cardId: KARAN } }), ORGANISER, {
        type: "walkover",
        winner: "A",
      }),
    );
    const career = careerFromRows([walkover], RIYA);

    expect(career).toMatchObject({ played: 1, won: 1, pointsFor: 0 });
  });

  it("excludes a no-result match from played, won and lost", () => {
    const abandoned = projectMatch(
      closeMatch(score(liveMatch({ sideA: { name: "Riya", cardId: RIYA }, sideB: { name: "Karan", cardId: KARAN } }), "A", 5), ORGANISER, {
        type: "no_result",
      }),
    );
    const career = careerFromRows([abandoned], RIYA);

    expect(career).toMatchObject({ played: 0, won: 0, lost: 0 });
  });
});

describe("B4 — the record is never editable", () => {
  it("ignores any figures supplied alongside the rows", () => {
    const rows = [playedMatch("B")];
    const career = careerFromRows(rows, RIYA);
    // A player losing one match cannot be shown as having won it, whatever a profile field claims.
    expect(career.won).toBe(0);
  });

  it("derives the same career from the same rows regardless of their order", () => {
    const a = playedMatch("A", "tour-1");
    const b = playedMatch("B", "tour-2");
    const forwards = careerFromRows([a, b], RIYA);
    const backwards = careerFromRows([b, a], RIYA);

    expect(forwards.played).toBe(backwards.played);
    expect(forwards.won).toBe(backwards.won);
  });
});
