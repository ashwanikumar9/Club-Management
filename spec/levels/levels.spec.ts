/**
 * Competition levels and the verification that gates them.
 *
 * The claim under test throughout: a tournament cannot raise its own level. Anyone can type "State
 * Championship" into a form, and if typing it were enough then a verified state record would be
 * worth exactly as much as a Sunday league, which is to say nothing.
 */
import { describe, expect, it } from "vitest";
import {
  effectiveLevel,
  isVerifiedLevel,
  LEVELS,
  rankOf,
  verifiedLevel,
  verifyingBody,
  type OrganiserVerification,
} from "../../src/lib/integrity/levels";

const ORG = "+919876543210";
const OTHER = "+919000000001";

const verification = (level: OrganiserVerification["level"], over: Partial<OrganiserVerification> = {}): OrganiserVerification => ({
  identity: ORG,
  level,
  body: `${level} body`,
  verifiedAt: "2026-01-01T00:00:00.000Z",
  ...over,
});

describe("the ladder", () => {
  it("runs from club to international", () => {
    expect(LEVELS).toEqual(["club", "district", "state", "national", "international"]);
  });

  it("ranks higher levels above lower ones", () => {
    expect(rankOf("national")).toBeGreaterThan(rankOf("district"));
  });

  it("treats only above-club levels as verified", () => {
    expect(isVerifiedLevel("club")).toBe(false);
    expect(isVerifiedLevel("district")).toBe(true);
  });
});

describe("what an organiser may claim", () => {
  it("is club when they have no verification at all", () => {
    expect(verifiedLevel(ORG, [])).toBe("club");
  });

  it("is the highest level they hold", () => {
    expect(verifiedLevel(ORG, [verification("district"), verification("state")])).toBe("state");
  });

  it("ignores another organiser's verification", () => {
    expect(verifiedLevel(OTHER, [verification("national")])).toBe("club");
  });
});

describe("the level a result actually counts at", () => {
  it("is club when there is no tournament", () => {
    expect(effectiveLevel(null, [])).toBe("club");
  });

  it("is club when an unverified organiser claims state", () => {
    expect(effectiveLevel({ organiser: ORG, claimedLevel: "state" }, [])).toBe("club");
  });

  it("stands when the organiser is verified at that level", () => {
    expect(effectiveLevel({ organiser: ORG, claimedLevel: "state" }, [verification("state")])).toBe("state");
  });

  it("is capped at the verification, not the claim", () => {
    expect(effectiveLevel({ organiser: ORG, claimedLevel: "national" }, [verification("district")])).toBe("district");
  });

  it("honours a claim below the verification, so a state body can run a club event", () => {
    expect(effectiveLevel({ organiser: ORG, claimedLevel: "club" }, [verification("national")])).toBe("club");
  });

  it("defaults to club when a verified organiser claims nothing", () => {
    expect(effectiveLevel({ organiser: ORG }, [verification("state")])).toBe("club");
  });
});

describe("revoking a verification", () => {
  const revoked = [verification("state", { revokedAt: "2026-06-01T00:00:00.000Z" })];

  it("does not rewrite results played while it was valid", () => {
    expect(effectiveLevel({ organiser: ORG, claimedLevel: "state" }, revoked, "2026-03-01T00:00:00.000Z")).toBe("state");
  });

  it("applies to results played after it was withdrawn", () => {
    expect(effectiveLevel({ organiser: ORG, claimedLevel: "state" }, revoked, "2026-09-01T00:00:00.000Z")).toBe("club");
  });

  it("is treated as withdrawn when no date is given, since the present is the safe reading", () => {
    expect(effectiveLevel({ organiser: ORG, claimedLevel: "state" }, revoked)).toBe("club");
  });
});

describe("attribution", () => {
  it("names the body behind the highest verification", () => {
    expect(verifyingBody(ORG, [verification("district"), verification("state")])).toBe("state body");
  });

  it("names nobody when there is no verification", () => {
    expect(verifyingBody(ORG, [])).toBeNull();
  });
});
