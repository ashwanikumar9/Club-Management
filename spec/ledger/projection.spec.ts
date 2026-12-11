/**
 * Requirements B1-B2: the projection function and the relational read model.
 *
 * Module to build: src/lib/ledger/projection.ts
 *
 * Contract these tests assume:
 *   projectMatch(match, context?): LedgerRows
 *   type LedgerRows = {
 *     match: MatchRow;            // one row
 *     sides: MatchSideRow[];      // two rows
 *     points: PointRow[];         // one per live point event, in play order
 *     players: PlayerRow[];       // one per distinct card id seen
 *   }
 *
 * The function must be pure and deterministic: the same document always yields the same rows, so the
 * whole archive can be re-projected whenever the read-model schema changes. That re-runnability matters
 * more than getting the schema right first time.
 */
import { describe, expect, it } from "vitest";
import { closeMatch, deletePoint, undoLast } from "../../src/lib/rally/mutations";
import { projectMatch } from "../../src/lib/ledger/projection";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";

describe("B1 — the match row", () => {
  it("carries the result, the sport and the closing details", () => {
    const match = closedMatch();
    const { match: row } = projectMatch(match);

    expect(row).toMatchObject({
      matchId: match.id,
      sport: "badminton",
      format: "singles",
      status: "closed",
      winnerSide: "A",
      setsWonA: 2,
      setsWonB: 0,
      organiser: ORGANISER,
    });
    expect(row.closedAt).toBeTruthy();
  });

  it("records a walkover as a result with no points played", () => {
    const match = closeMatch(liveMatch(), ORGANISER, { type: "walkover", winner: "B" });
    const rows = projectMatch(match);

    expect(rows.match.outcomeType).toBe("walkover");
    expect(rows.match.winnerSide).toBe("B");
    expect(rows.points).toHaveLength(0);
  });

  it("refuses to project a match that is not closed", () => {
    expect(() => projectMatch(liveMatch())).toThrow();
  });
});

describe("B1 — the side rows", () => {
  it("produces one row per side with the entrant name and player card links", () => {
    const match = closedMatch({ sideA: { name: "Riya", cardId: "card-riya" }, sideB: { name: "Karan", cardId: "card-karan" } });
    const { sides } = projectMatch(match);

    expect(sides).toHaveLength(2);
    expect(sides.find((s) => s.side === "A")).toMatchObject({ name: "Riya", won: true });
    expect(sides.find((s) => s.side === "B")).toMatchObject({ name: "Karan", won: false });
  });

  it("records points for and against per side", () => {
    const { sides } = projectMatch(closedMatch());
    expect(sides.find((s) => s.side === "A")).toMatchObject({ pointsFor: 42, pointsAgainst: 0 });
    expect(sides.find((s) => s.side === "B")).toMatchObject({ pointsFor: 0, pointsAgainst: 42 });
  });
});

describe("B1 — the point rows", () => {
  it("produces one row per point, in play order, with the set index and running score", () => {
    let match = liveMatch();
    match = score(match, "A", 21);
    match = score(match, "B", 21);
    match = score(match, "A", 21);
    const { points } = projectMatch(closeMatch(match, ORGANISER));

    expect(points).toHaveLength(63);
    expect(points[0]).toMatchObject({ setIndex: 0, side: "A", scoreA: 1, scoreB: 0, ordinal: 1 });
    expect(points[20]).toMatchObject({ setIndex: 0, scoreA: 21, scoreB: 0 });
    expect(points[21]).toMatchObject({ setIndex: 1, side: "B", scoreA: 0, scoreB: 1 });
    expect(points.at(-1)).toMatchObject({ setIndex: 2 });
  });

  it("excludes undone points, so the read model matches what the scoreboard showed", () => {
    let match = score(liveMatch(), "A", 3);
    const last = match.events.at(-1)!;
    match = undoLast(match, last.id, ORGANISER);
    // 3 scored, 1 undone, so 19 more finish the first game at 21.
    match = score(match, "A", 19);
    match = score(match, "A", 21);

    const { points } = projectMatch(closeMatch(match, ORGANISER));
    expect(points).toHaveLength(42);
    expect(points.some((p) => p.eventId === last.id)).toBe(false);
  });

  it("excludes points the organiser deleted after close", () => {
    const match = closedMatch();
    const target = match.events[5];
    const corrected = deletePoint(match, ORGANISER, target.id);

    const { points } = projectMatch(corrected);
    expect(points.some((p) => p.eventId === target.id)).toBe(false);
    expect(points).toHaveLength(41);
  });

  it("keeps the action and credited player when the scorer recorded them", () => {
    const match = closedMatch();
    const { points } = projectMatch(match);
    // Every row must expose the columns even when the scorer skipped the detail prompt.
    for (const row of points) {
      expect(row).toHaveProperty("actionKey");
      expect(row).toHaveProperty("actorCardId");
    }
  });
});

describe("B2 — re-runnability", () => {
  it("is deterministic: projecting twice gives identical rows", () => {
    const match = closedMatch();
    expect(projectMatch(match)).toEqual(projectMatch(match));
  });

  it("does not mutate the source document", () => {
    const match = closedMatch();
    const before = JSON.stringify(match);
    projectMatch(match);
    expect(JSON.stringify(match)).toBe(before);
  });

  it("emits one player row per distinct card, ready to upsert into dim_player", () => {
    const match = closedMatch({ sideA: { name: "Riya", cardId: "card-riya" }, sideB: { name: "Karan", cardId: "card-karan" } });
    const { players } = projectMatch(match);

    expect(players.map((p) => p.cardId).sort()).toEqual(["card-karan", "card-riya"]);
  });

  it("emits no player rows for players entered without a card", () => {
    const { players } = projectMatch(closedMatch());
    expect(players).toHaveLength(0);
  });
});
