/**
 * Officials, the toss and the schedule — the facts the Info tab is built from.
 *
 * None of it touches the score, which is exactly why it needs pinning down: a field nothing
 * validates is a field that quietly stores "  " and prints an empty row on a result sheet.
 */
import { describe, expect, it } from "vitest";
import { cleanOfficials, describeToss, formatSchedule, noOfficials } from "@/lib/officials";

describe("cleanOfficials", () => {
  it("keeps what was typed and trims it", () => {
    expect(cleanOfficials({ referee: "  R. Venkatesh  ", matchNumber: "Match 12" })).toEqual({
      referee: "R. Venkatesh",
      tableOfficial: undefined,
      matchNumber: "Match 12",
    });
  });

  it("stores nothing at all when the form was left alone", () => {
    expect(cleanOfficials({ referee: "", assistants: ["", "  "], tableOfficial: " " })).toBeUndefined();
  });

  it("drops the empty assistants rather than storing blanks between the names", () => {
    expect(cleanOfficials({ assistants: ["S. Kumar", "  ", "A. Das"] })?.assistants).toEqual(["S. Kumar", "A. Das"]);
  });

  it("caps a name, so a pasted paragraph cannot stretch the Info tab", () => {
    const long = "x".repeat(200);
    expect(cleanOfficials({ referee: long })?.referee).toHaveLength(80);
  });
});

describe("noOfficials", () => {
  it("is true for nothing and for an object with nothing in it", () => {
    expect(noOfficials(undefined)).toBe(true);
    expect(noOfficials({})).toBe(true);
    expect(noOfficials({ assistants: [] })).toBe(true);
  });

  it("is false as soon as one field is filled", () => {
    expect(noOfficials({ matchNumber: "Match 1" })).toBe(false);
    expect(noOfficials({ assistants: ["S. Kumar"] })).toBe(false);
  });
});

describe("formatSchedule", () => {
  it("writes the date and time the way a person reads them", () => {
    expect(formatSchedule({ date: "2026-12-18", time: "09:05" })).toBe("18 Dec 2026, 9:05 AM");
    expect(formatSchedule({ date: "2026-01-02", time: "17:30" })).toBe("2 Jan 2026, 5:30 PM");
  });

  it("handles noon and midnight, where a naive 12-hour clock goes wrong", () => {
    expect(formatSchedule({ time: "12:00" })).toBe("12:00 PM");
    expect(formatSchedule({ time: "00:30" })).toBe("12:30 AM");
  });

  it("is empty when nothing was scheduled, so the caller can say 'Not set' in its own words", () => {
    expect(formatSchedule(undefined)).toBe("");
    expect(formatSchedule({ court: "Court 2" })).toBe("");
  });

  it("gives back whatever was stored when it cannot be parsed, rather than losing it", () => {
    expect(formatSchedule({ date: "sometime" })).toBe("sometime");
  });
});

describe("describeToss", () => {
  it("names the side and the choice", () => {
    expect(describeToss({ wonBy: "A", chose: "to kick off" }, () => "Bihar FC")).toBe(
      "Bihar FC won the toss and chose to kick off",
    );
  });

  it("is empty with no toss recorded", () => {
    expect(describeToss(undefined, () => "Bihar FC")).toBe("");
  });
});
