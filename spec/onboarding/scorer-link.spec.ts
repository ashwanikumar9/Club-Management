/**
 * Requirement A5: scorer onboarding through one link.
 *
 * The thing being protected here is the single-active-scorer rule. A link that both grants access
 * and seizes control would let a volunteer who opens it mid-game silently take the match off the
 * person currently scoring.
 */
import { describe, expect, it } from "vitest";
import { closeMatch, joinAsScorer, newScorerCode, hasScoringAccess } from "../../src/lib/rally/mutations";
import { liveMatch, ORGANISER, score } from "../fixtures";

const VOLUNTEER = "+919000000077";

describe("the invite code", () => {
  it("is created with the match", () => {
    expect(liveMatch().scorerCode).toMatch(/^[a-z0-9]{10,}$/);
  });

  it("differs between matches", () => {
    expect(liveMatch().scorerCode).not.toBe(liveMatch().scorerCode);
  });
});

describe("joining", () => {
  it("grants scoring access to someone holding the link", () => {
    const m = liveMatch();
    const joined = joinAsScorer(m, m.scorerCode!, VOLUNTEER);
    expect(hasScoringAccess(joined, VOLUNTEER)).toBe(true);
  });

  it("does not hand over control, so the active scorer keeps scoring", () => {
    const m = score(liveMatch(), "A", 3);
    const joined = joinAsScorer(m, m.scorerCode!, VOLUNTEER);
    expect(joined.activeScorer).toBe(ORGANISER);
  });

  it("records the join in the change log", () => {
    const m = liveMatch();
    const joined = joinAsScorer(m, m.scorerCode!, VOLUNTEER);
    expect(joined.history.at(-1)).toMatchObject({ kind: "scorer" });
    expect(joined.history.at(-1)!.summary).toContain(VOLUNTEER);
  });

  it("is idempotent, so opening the link twice adds one scorer", () => {
    const m = liveMatch();
    const once = joinAsScorer(m, m.scorerCode!, VOLUNTEER);
    const twice = joinAsScorer(once, m.scorerCode!, VOLUNTEER);
    expect(twice.scorers.filter((s) => s.user === VOLUNTEER)).toHaveLength(1);
  });

  it("does nothing when the organiser opens their own link", () => {
    const m = liveMatch();
    expect(joinAsScorer(m, m.scorerCode!, ORGANISER).scorers).toEqual(m.scorers);
  });

  it("refuses a wrong code", () => {
    expect(() => joinAsScorer(liveMatch(), "not-the-code", VOLUNTEER)).toThrow(/no longer valid/);
  });

  it("refuses once the match is closed", () => {
    const m = closeMatch(liveMatch(), ORGANISER, { type: "no_result" });
    expect(() => joinAsScorer(m, m.scorerCode!, VOLUNTEER)).toThrow(/closed/);
  });
});

describe("rotating the link", () => {
  it("invalidates the old code", () => {
    const m = liveMatch();
    const rotated = newScorerCode(m, ORGANISER);
    expect(rotated.scorerCode).not.toBe(m.scorerCode);
    expect(() => joinAsScorer(rotated, m.scorerCode!, VOLUNTEER)).toThrow(/no longer valid/);
  });

  it("lets someone join with the new code", () => {
    const rotated = newScorerCode(liveMatch(), ORGANISER);
    expect(hasScoringAccess(joinAsScorer(rotated, rotated.scorerCode!, VOLUNTEER), VOLUNTEER)).toBe(true);
  });

  it("is organiser-only: a scorer cannot rotate the link", () => {
    const base = liveMatch();
    const joined = joinAsScorer(base, base.scorerCode!, VOLUNTEER);
    expect(() => newScorerCode(joined, VOLUNTEER)).toThrow(/Only the organiser/);
  });

  it("keeps existing scorers when the code changes", () => {
    const base = liveMatch();
    const joined = joinAsScorer(base, base.scorerCode!, VOLUNTEER);
    expect(newScorerCode(joined, ORGANISER).scorers).toHaveLength(joined.scorers.length);
  });
});
