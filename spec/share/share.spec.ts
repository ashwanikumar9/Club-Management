/**
 * Requirement A7: shareable result artifacts.
 *
 * Module to build: src/lib/share/share.ts
 *
 * Contract these tests assume:
 *   shareText(match, options?): string                  // WhatsApp-ready, plain text
 *   resultCardPayload(match): ResultCard                 // data for the rendered result image
 *   standingsShareText(tournament, table): string
 *
 * This is the growth loop. It is also the single place where a privacy mistake would be most damaging,
 * because the output is designed to leave the app: a contact number in a shared card is a contact number
 * in a WhatsApp group.
 */
import { describe, expect, it } from "vitest";
import { closeMatch } from "../../src/lib/rally/mutations";
import { resultCardPayload, shareText } from "../../src/lib/share/share";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";

describe("A7 — share text", () => {
  it("names the winner and gives the set scores", () => {
    const text = shareText(closedMatch());
    expect(text).toContain("Riya");
    expect(text).toContain("21-0");
  });

  it("stays short enough to read in a WhatsApp preview", () => {
    expect(shareText(closedMatch()).length).toBeLessThanOrEqual(280);
  });

  it("includes a link when one is supplied", () => {
    const text = shareText(closedMatch(), { url: "https://example.com/matches/m1" });
    expect(text).toContain("https://example.com/matches/m1");
  });

  it("describes a live match as in progress rather than claiming a winner", () => {
    const text = shareText(score(liveMatch(), "A", 11));
    expect(text.toLowerCase()).toMatch(/live|in progress|11/);
    expect(text.toLowerCase()).not.toContain("beat");
  });

  it("describes a walkover honestly", () => {
    const walkover = closeMatch(liveMatch(), ORGANISER, { type: "walkover", winner: "A" });
    expect(shareText(walkover).toLowerCase()).toContain("walkover");
  });

  it("never leaks a contact number or email", () => {
    const text = shareText(closedMatch(), { url: "https://example.com/m1" });
    expect(text).not.toContain(ORGANISER);
    expect(text).not.toMatch(/\+\d{10,}/);
    expect(text).not.toMatch(/[\w.]+@[\w.]+/);
  });
});

describe("A7 — result card payload", () => {
  it("carries the two side names, the set scores and the winner", () => {
    const card = resultCardPayload(closedMatch());
    expect(card).toMatchObject({ sport: "badminton", winnerSide: "A" });
    expect(card.sides.map((s: { name: string }) => s.name)).toEqual(["Riya", "Karan"]);
    expect(card.sets).toEqual([
      { A: 21, B: 0 },
      { A: 21, B: 0 },
    ]);
  });

  it("carries no contact details at all", () => {
    const card = resultCardPayload(closedMatch());
    expect(JSON.stringify(card)).not.toContain(ORGANISER);
  });

  it("includes the tournament label when the match belongs to one", () => {
    const match = { ...closedMatch(), tournament: { id: "tour-1", fixtureId: "f1", label: "Semi-final" } };
    expect(resultCardPayload(match).context).toContain("Semi-final");
  });

  it("is serialisable, so it can be handed to an image renderer", () => {
    expect(() => JSON.parse(JSON.stringify(resultCardPayload(closedMatch())))).not.toThrow();
  });
});
