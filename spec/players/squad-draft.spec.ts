/**
 * Writing a shirt number back into a squad that is still plain text.
 *
 * The creation form has no match to attach a number to yet, so the number lives in the text. The
 * guarantee worth pinning down is the round trip: whatever `withJersey` writes, `parseSquad` reads
 * back as that number and the same name and contact.
 */
import { describe, expect, it } from "vitest";
import { withJersey } from "@/components/players/SquadDraftNumbers";
import { parseSquad } from "@/lib/players/squad";

const back = (line: string) => parseSquad(line)[0];

describe("withJersey", () => {
  it("adds a number to a bare name", () => {
    expect(withJersey("Sunil Chhetri", "11")).toBe("11 Sunil Chhetri");
  });

  it("replaces the number already there rather than stacking a second one", () => {
    expect(withJersey("9 Sunil Chhetri", "11")).toBe("11 Sunil Chhetri");
    expect(withJersey("9. Sunil Chhetri", "11")).toBe("11 Sunil Chhetri");
    expect(withJersey("9) Sunil Chhetri", "11")).toBe("11 Sunil Chhetri");
  });

  it("strips the number when given an empty value", () => {
    expect(withJersey("9 Sunil Chhetri", "")).toBe("Sunil Chhetri");
    expect(withJersey("Sunil Chhetri", "  ")).toBe("Sunil Chhetri");
  });

  it("keeps the contact, so a number never costs a player their card", () => {
    const line = withJersey("9 Sunil Chhetri 9876543210", "11");
    expect(back(line)).toEqual({ jersey: "11", name: "Sunil Chhetri", contact: "+919876543210" });
  });

  it("round-trips through parseSquad", () => {
    for (const n of ["1", "7", "99", "100"]) {
      expect(back(withJersey("Gurpreet Singh", n))).toMatchObject({ jersey: n, name: "Gurpreet Singh" });
    }
  });

  it("leaves a name that merely starts with a digit-like word alone", () => {
    expect(back(withJersey("Ravi 2nd", "4"))).toMatchObject({ jersey: "4", name: "Ravi 2nd" });
  });
});
