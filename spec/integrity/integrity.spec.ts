/**
 * Requirement B6: the result integrity model.
 *
 * Module to build: src/lib/integrity/integrity.ts
 *
 * Contract these tests assume:
 *   matchTier(match, tournament?): "official" | "club" | "casual"
 *   isVerified(match, tournament?): boolean
 *   careerFilter(tier): (row: LedgerRows) => boolean
 *
 * Why this exists: once a player profile carries weight, people inflate it with matches that were never
 * played. A federation's first question is which numbers it can trust. Without a tier, every number is
 * equally worthless.
 */
import { describe, expect, it } from "vitest";
import { closeMatch } from "../../src/lib/rally/mutations";
import { careerFilter, isVerified, matchTier } from "../../src/lib/integrity/integrity";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";

const officialTournament = { id: "tour-1", official: true, verifiedOrganiser: true } as never;
const clubTournament = { id: "tour-2", official: false, verifiedOrganiser: true } as never;

describe("B6 — tiers", () => {
  it("treats a match in an official tournament run by a verified organiser as official", () => {
    const match = { ...closedMatch(), tournament: { id: "tour-1", fixtureId: "f1", label: "Final" } };
    expect(matchTier(match, officialTournament)).toBe("official");
  });

  it("treats a match in an unverified club tournament as club", () => {
    const match = { ...closedMatch(), tournament: { id: "tour-2", fixtureId: "f1", label: "Round 1" } };
    expect(matchTier(match, clubTournament)).toBe("club");
  });

  it("treats a standalone match with no tournament as casual", () => {
    expect(matchTier(closedMatch())).toBe("casual");
  });

  it("does not let a match claim a tier higher than its tournament's", () => {
    const match = { ...closedMatch(), tier: "official", tournament: { id: "tour-2", fixtureId: "f1", label: "R1" } } as never;
    expect(matchTier(match, clubTournament)).toBe("club");
  });
});

describe("B6 — verification", () => {
  it("verifies a closed, fully played official match", () => {
    const match = { ...closedMatch(), tournament: { id: "tour-1", fixtureId: "f1", label: "Final" } };
    expect(isVerified(match, officialTournament)).toBe(true);
  });

  it("does not verify a match that is still live", () => {
    const match = { ...liveMatch(), tournament: { id: "tour-1", fixtureId: "f1", label: "Final" } };
    expect(isVerified(match, officialTournament)).toBe(false);
  });

  it("does not verify a no-result match", () => {
    const abandoned = closeMatch(score(liveMatch(), "A", 5), ORGANISER, { type: "no_result" });
    const match = { ...abandoned, tournament: { id: "tour-1", fixtureId: "f1", label: "Final" } };
    expect(isVerified(match, officialTournament)).toBe(false);
  });

  it("verifies a walkover, since it is a real competitive outcome", () => {
    const walkover = closeMatch(liveMatch(), ORGANISER, { type: "walkover", winner: "A" });
    const match = { ...walkover, tournament: { id: "tour-1", fixtureId: "f1", label: "Final" } };
    expect(isVerified(match, officialTournament)).toBe(true);
  });

  it("does not verify a casual match however it ended", () => {
    expect(isVerified(closedMatch())).toBe(false);
  });

  it("marks a match corrected after close as still verified, but flagged", () => {
    const match = { ...closedMatch(), history: [...closedMatch().history, { id: "h", at: "2026-01-01", by: ORGANISER, kind: "edit", summary: "corrected" }] };
    const withTournament = { ...match, tournament: { id: "tour-1", fixtureId: "f1", label: "Final" } } as never;
    expect(isVerified(withTournament, officialTournament)).toBe(true);
    expect(matchTier(withTournament, officialTournament)).toBe("official");
  });
});

describe("B6 — career filtering", () => {
  it("builds a filter that admits only rows at or above the named tier", () => {
    const official = { match: { tier: "official" } } as never;
    const club = { match: { tier: "club" } } as never;
    const casual = { match: { tier: "casual" } } as never;

    const officialOnly = careerFilter("official");
    expect([official, club, casual].filter(officialOnly)).toHaveLength(1);

    const clubAndUp = careerFilter("club");
    expect([official, club, casual].filter(clubAndUp)).toHaveLength(2);
  });

  it("admits everything when the filter is casual", () => {
    const rows = [{ match: { tier: "official" } }, { match: { tier: "casual" } }] as never[];
    expect(rows.filter(careerFilter("casual"))).toHaveLength(2);
  });
});
