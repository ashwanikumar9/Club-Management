/**
 * Requirement B7: export and read API.
 *
 * The assertions that matter here are the negative ones. An export is a file that gets forwarded, so
 * the tests check what must never be in it as carefully as what must.
 */
import { describe, expect, it } from "vitest";
import { careerFromRows } from "../../src/lib/ledger/career";
import { projectMatch } from "../../src/lib/ledger/projection";
import { careerJson, csvCell, envelope, matchesCsv, pointsCsv, toCsv } from "../../src/lib/export/export";
import { closeMatch } from "../../src/lib/rally/mutations";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";

const RIYA = "card-riya";
const KARAN = "card-karan";
const rowsFor = () =>
  projectMatch(closedMatch({ sideA: { name: "Riya", cardId: RIYA }, sideB: { name: "Karan", cardId: KARAN } }));

describe("CSV quoting", () => {
  it("quotes a value containing a comma", () => {
    expect(csvCell("Patna, Bihar")).toBe('"Patna, Bihar"');
  });

  it("doubles embedded quotes", () => {
    expect(csvCell('He said "go"')).toBe('"He said ""go"""');
  });

  it("quotes a value containing a newline", () => {
    expect(csvCell("a\nb")).toBe('"a\nb"');
  });

  it("renders null and undefined as empty, not as the words", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("joins array values rather than emitting [object Object]", () => {
    expect(csvCell(["Riya", "Dev"])).toBe("Riya | Dev");
  });

  it("writes a header row followed by one line per row", () => {
    expect(toCsv(["a", "b"], [[1, 2], [3, 4]])).toBe("a,b\n1,2\n3,4");
  });
});

describe("match export", () => {
  it("writes one row per match under the documented headers", () => {
    const csv = matchesCsv([rowsFor(), rowsFor()]);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("match_id,sport,format,tier");
  });

  it("names the winner rather than the side letter", () => {
    const csv = matchesCsv([rowsFor()]);
    expect(csv).toContain("Riya");
    expect(csv.split("\n")[1].split(",").at(-3)).toBe("Riya");
  });

  it("records a walkover's outcome", () => {
    const walkover = projectMatch(closeMatch(liveMatch(), ORGANISER, { type: "walkover", winner: "B" }));
    expect(matchesCsv([walkover])).toContain("walkover");
  });

  it("carries no contact details", () => {
    const csv = matchesCsv([rowsFor()]);
    expect(csv).not.toContain(ORGANISER);
    expect(csv).not.toMatch(/\+\d{10,}/);
    expect(csv).not.toMatch(/[\w.]+@[\w.]+/);
  });
});

describe("point export", () => {
  it("writes one row per point across every match given", () => {
    const csv = pointsCsv([rowsFor(), rowsFor()]);
    expect(csv.split("\n")).toHaveLength(85); // header + 42 + 42
  });

  it("carries the running score on every row", () => {
    const csv = pointsCsv([rowsFor()]);
    expect(csv.split("\n")[1]).toContain(",1,0,");
  });

  it("produces only a header when there are no points", () => {
    const walkover = projectMatch(closeMatch(liveMatch(), ORGANISER, { type: "walkover", winner: "A" }));
    expect(pointsCsv([walkover]).split("\n")).toHaveLength(1);
  });
});

describe("JSON envelope", () => {
  it("states a version and a count so a consumer can tell what it is reading", () => {
    const e = envelope([1, 2, 3], 3, new Date("2026-12-11T00:00:00.000Z"));
    expect(e).toMatchObject({ version: 1, count: 3, generatedAt: "2026-12-11T00:00:00.000Z" });
  });
});

describe("career JSON", () => {
  it("publishes the record and nothing else", () => {
    const career = careerFromRows([rowsFor()], RIYA);
    const json = careerJson(career);

    expect(json).toMatchObject({ cardId: RIYA, played: 1, won: 1 });
    expect(Object.keys(json).sort()).toEqual(
      ["bySport", "cardId", "form", "lost", "played", "pointsAgainst", "pointsFor", "winRate", "won"].sort(),
    );
  });

  it("drops headToHead, which is a function and would serialise to nothing useful", () => {
    const json = careerJson(careerFromRows([rowsFor()], RIYA)) as unknown as Record<string, unknown>;
    expect(json.headToHead).toBeUndefined();
  });

  it("is serialisable without loss", () => {
    const json = careerJson(careerFromRows([rowsFor()], RIYA));
    expect(JSON.parse(JSON.stringify(json))).toEqual(json);
  });
});
