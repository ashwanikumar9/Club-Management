/**
 * The player record, split by level and sport.
 *
 * The property that matters: no row ever blends levels. A reader looking at the state row must be
 * seeing state matches only, because the whole purpose of the split is to let them judge the number
 * by the company it was earned in.
 */
import { describe, expect, it } from "vitest";
import { playerRecord } from "../../src/lib/ledger/record";
import { projectMatch } from "../../src/lib/ledger/projection";
import type { EventLevel } from "../../src/lib/integrity/levels";
import { closeMatch } from "../../src/lib/rally/mutations";
import { liveMatch, ORGANISER, score } from "../fixtures";

const RIYA = "card-riya";
const KARAN = "card-karan";

let seq = 0;
const nextClosedAt = () => new Date(Date.UTC(2026, 0, ++seq)).toISOString();

function played(winner: "A" | "B", level: EventLevel, label = "Round 1", sport: "badminton" | "volleyball" = "badminton") {
  let m = liveMatch({ sport, format: sport === "volleyball" ? "team" : "singles", sideA: { name: "Riya", cardId: RIYA }, sideB: { name: "Karan", cardId: KARAN } });
  const target = sport === "volleyball" ? 25 : 21;
  const sets = sport === "volleyball" ? 3 : 2;
  for (let i = 0; i < sets; i += 1) m = score(m, winner, target);
  const closed = {
    ...closeMatch(m, ORGANISER),
    closedAt: nextClosedAt(),
    tournament: { id: `t-${level}`, fixtureId: "f1", label },
  };
  return { rows: projectMatch(closed), level };
}

const resolver = (entries: { rows: ReturnType<typeof projectMatch>; level: EventLevel }[]) => {
  const byId = new Map(entries.map((e) => [e.rows.match.matchId, e.level]));
  return (rows: ReturnType<typeof projectMatch>) => byId.get(rows.match.matchId) ?? "club";
};

function recordOf(entries: { rows: ReturnType<typeof projectMatch>; level: EventLevel }[]) {
  return playerRecord(entries.map((e) => e.rows), RIYA, resolver(entries));
}

describe("rows per level", () => {
  it("keeps each level's matches in its own row", () => {
    const entries = [played("A", "state"), played("B", "state"), played("A", "club")];
    const record = recordOf(entries);

    const state = record.byLevel.find((r) => r.level === "state")!;
    const club = record.byLevel.find((r) => r.level === "club")!;
    expect(state).toMatchObject({ played: 2, won: 1 });
    expect(club).toMatchObject({ played: 1, won: 1 });
  });

  it("orders rows with the highest level first", () => {
    const entries = [played("A", "club"), played("A", "national"), played("A", "district")];
    expect(recordOf(entries).byLevel.map((r) => r.level)).toEqual(["national", "district", "club", "all"]);
  });

  it("ends with an all row that totals every level", () => {
    const entries = [played("A", "state"), played("B", "club")];
    const all = recordOf(entries).byLevel.at(-1)!;
    expect(all).toMatchObject({ level: "all", played: 2, won: 1 });
  });

  it("omits a level the player has never played at", () => {
    expect(recordOf([played("A", "club")]).byLevel.map((r) => r.level)).toEqual(["club", "all"]);
  });

  it("reports which levels carry a verified record", () => {
    const entries = [played("A", "state"), played("A", "district"), played("A", "club")];
    expect(recordOf(entries).verifiedLevels).toEqual(["state", "district"]);
  });

  it("reports no verified levels for a club-only player", () => {
    expect(recordOf([played("A", "club")]).verifiedLevels).toEqual([]);
  });
});

describe("the numbers in a row", () => {
  it("counts sets won and lost from the player's own side", () => {
    const row = recordOf([played("A", "state")]).byLevel[0];
    expect(row).toMatchObject({ setsWon: 2, setsLost: 0 });
  });

  it("totals points for and against", () => {
    const row = recordOf([played("A", "state")]).byLevel[0];
    expect(row).toMatchObject({ pointsFor: 42, pointsAgainst: 0 });
  });

  it("computes a win rate", () => {
    const record = recordOf([played("A", "club"), played("B", "club")]);
    expect(record.byLevel[0].winRate).toBeCloseTo(0.5, 5);
  });

  it("counts a final won as a title, and a semi-final as not one", () => {
    const entries = [played("A", "state", "Final"), played("A", "state", "Semi-final")];
    expect(recordOf(entries).byLevel[0].titles).toBe(1);
  });

  it("does not count a final lost as a title", () => {
    expect(recordOf([played("B", "state", "Final")]).byLevel[0].titles).toBe(0);
  });

  it("gives recent form per level, most recent first", () => {
    const entries = [played("B", "state"), played("A", "state"), played("A", "club")];
    expect(recordOf(entries).byLevel.find((r) => r.level === "state")!.form).toEqual(["W", "L"]);
  });
});

describe("the per-sport split", () => {
  it("gives a row per sport played", () => {
    const entries = [played("A", "club", "Round 1", "badminton"), played("A", "club", "Round 1", "volleyball")];
    expect(recordOf(entries).bySport.map((r) => r.sport).sort()).toEqual(["badminton", "volleyball"]);
  });

  it("does not blend sports in one row", () => {
    const entries = [played("A", "club", "Round 1", "badminton"), played("B", "club", "Round 1", "volleyball")];
    const record = recordOf(entries);
    expect(record.bySport.find((r) => r.sport === "badminton")).toMatchObject({ played: 1, won: 1 });
    expect(record.bySport.find((r) => r.sport === "volleyball")).toMatchObject({ played: 1, won: 0 });
  });
});

describe("exclusions", () => {
  it("leaves a no-result match out of every row", () => {
    const abandoned = {
      rows: projectMatch(
        closeMatch(score(liveMatch({ sideA: { name: "Riya", cardId: RIYA }, sideB: { name: "Karan", cardId: KARAN } }), "A", 5), ORGANISER, { type: "no_result" }),
      ),
      level: "club" as EventLevel,
    };
    expect(recordOf([abandoned]).byLevel).toEqual([expect.objectContaining({ level: "all", played: 0 })]);
  });

  it("returns an empty record for a player with no matches", () => {
    const record = playerRecord([], RIYA, () => "club");
    expect(record.byLevel).toEqual([expect.objectContaining({ level: "all", played: 0 })]);
    expect(record.verifiedLevels).toEqual([]);
  });
});

describe("draws", () => {
  it("counts a level match as drawn, not lost", () => {
    const drawn = {
      rows: {
        match: { matchId: "d1", sport: "kabaddi", winnerSide: null, outcomeType: null, closedAt: "2026-02-01T00:00:00.000Z", tournamentLabel: null },
        sides: [
          { side: "A", cardIds: [RIYA], won: false, setsWon: 0, pointsFor: 10, pointsAgainst: 10 },
          { side: "B", cardIds: [KARAN], won: false, setsWon: 0, pointsFor: 10, pointsAgainst: 10 },
        ],
        points: [],
        players: [],
      },
      level: "club" as EventLevel,
    } as never;

    const record = recordOf([drawn]);
    const all = record.byLevel.at(-1)!;
    expect(all).toMatchObject({ played: 1, won: 0, drawn: 1, lost: 0 });
  });

  it("shows a draw as D in recent form", () => {
    const drawn = {
      rows: {
        match: { matchId: "d2", sport: "kabaddi", winnerSide: null, outcomeType: null, closedAt: "2026-02-02T00:00:00.000Z", tournamentLabel: null },
        sides: [
          { side: "A", cardIds: [RIYA], won: false, setsWon: 0, pointsFor: 5, pointsAgainst: 5 },
          { side: "B", cardIds: [KARAN], won: false, setsWon: 0, pointsFor: 5, pointsAgainst: 5 },
        ],
        points: [],
        players: [],
      },
      level: "club" as EventLevel,
    } as never;
    expect(recordOf([drawn]).byLevel[0].form).toEqual(["D"]);
  });

  it("still counts a real defeat as a loss", () => {
    const record = recordOf([played("B", "club")]);
    expect(record.byLevel[0]).toMatchObject({ won: 0, lost: 1, drawn: 0 });
  });
});
