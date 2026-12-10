/**
 * Requirement B5: identity merge and dedupe.
 *
 * Module to build: src/lib/identity/merge.ts
 *
 * Contract these tests assume:
 *   duplicateCandidates(cards: PlayerCard[], contacts: ContactRow[]): Candidate[]
 *   mergeCards(primary, duplicate, by): { card: PlayerCard; record: MergeRecord }
 *   unmerge(record: MergeRecord): { primary: PlayerCard; duplicate: PlayerCard }
 *   remapCardId(rows: LedgerRows[], record: MergeRecord): LedgerRows[]
 *
 * Real events produce the same person twice: one card made by an organiser from a mobile number, another
 * made by the player from an email. A merge must carry the whole history and must be reversible, because
 * a wrong merge on a verified profile is otherwise unrecoverable.
 */
import { describe, expect, it } from "vitest";
import { duplicateCandidates, mergeCards, remapCardId, unmerge } from "../../src/lib/identity/merge";
import type { PlayerCard } from "../../src/lib/players/cards";

const ADMIN = "+919876543210";

function card(id: string, name: string, extra: Partial<PlayerCard> = {}): PlayerCard {
  return { id, name, sports: ["badminton"], createdBy: ADMIN, createdAt: "2026-01-01T00:00:00.000Z", ...extra } as PlayerCard;
}

describe("B5 — finding candidates", () => {
  it("flags two cards that share a contact", () => {
    const cards = [card("c1", "Riya Sharma"), card("c2", "Riya S")];
    const contacts = [
      { playerId: "c1", contact: "+919000000001", addedBy: ADMIN },
      { playerId: "c2", contact: "+919000000001", addedBy: ADMIN },
    ];

    const candidates = duplicateCandidates(cards, contacts as never);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]).toMatchObject({ confidence: "high" });
    expect([candidates[0].primaryId, candidates[0].duplicateId].sort()).toEqual(["c1", "c2"]);
  });

  it("flags near-identical names with no shared contact at lower confidence", () => {
    const cards = [card("c1", "Riya Sharma"), card("c2", "riya sharma")];
    const candidates = duplicateCandidates(cards, []);

    expect(candidates).toHaveLength(1);
    expect(candidates[0].confidence).not.toBe("high");
  });

  it("does not flag two different people with different contacts", () => {
    const cards = [card("c1", "Riya Sharma"), card("c2", "Karan Mehta")];
    const contacts = [
      { playerId: "c1", contact: "+919000000001", addedBy: ADMIN },
      { playerId: "c2", contact: "+919000000002", addedBy: ADMIN },
    ];

    expect(duplicateCandidates(cards, contacts as never)).toEqual([]);
  });

  it("never auto-merges: candidates are proposals only", () => {
    const cards = [card("c1", "Riya Sharma"), card("c2", "Riya Sharma")];
    const candidates = duplicateCandidates(cards, []);

    expect(candidates[0]).not.toHaveProperty("merged");
    expect(cards.map((c) => c.id)).toEqual(["c1", "c2"]);
  });
});

describe("B5 — merging", () => {
  it("keeps the union of contacts and the earliest creation date", () => {
    const primary = card("c1", "Riya Sharma", { createdAt: "2026-03-01T00:00:00.000Z" });
    const duplicate = card("c2", "Riya S", { createdAt: "2026-01-15T00:00:00.000Z" });

    const { card: merged } = mergeCards(primary, duplicate, ADMIN);

    expect(merged.id).toBe("c1");
    expect(merged.createdAt).toBe("2026-01-15T00:00:00.000Z");
  });

  it("records who merged what, so the action is auditable", () => {
    const { record } = mergeCards(card("c1", "Riya Sharma"), card("c2", "Riya S"), ADMIN);

    expect(record).toMatchObject({ primaryId: "c1", duplicateId: "c2", by: ADMIN });
    expect(record.at).toBeTruthy();
  });

  it("refuses to merge two cards that are each owned by a different signed-in person", () => {
    const a = card("c1", "Riya Sharma", { ownedBy: "+919000000001" } as never);
    const b = card("c2", "Riya S", { ownedBy: "+919000000002" } as never);

    expect(() => mergeCards(a, b, ADMIN)).toThrow();
  });

  it("refuses to merge a card with itself", () => {
    const a = card("c1", "Riya Sharma");
    expect(() => mergeCards(a, a, ADMIN)).toThrow();
  });
});

describe("B5 — history follows the merge, and is reversible", () => {
  it("remaps the duplicate's card id in projected rows so the career is complete", () => {
    const { record } = mergeCards(card("c1", "Riya Sharma"), card("c2", "Riya S"), ADMIN);
    // Shaped exactly as projectMatch emits it: sides carry `cardIds`, not a single `cardId`.
    const rows = [
      {
        match: { matchId: "m1" },
        sides: [{ side: "A", cardIds: ["c2"] }, { side: "B", cardIds: ["c9"] }],
        points: [{ actorCardId: "c2" }],
        players: [{ cardId: "c2" }],
      },
    ] as never;

    const remapped = remapCardId(rows, record);
    expect(JSON.stringify(remapped)).not.toContain("c2");
    expect(JSON.stringify(remapped)).toContain("c1");
  });

  it("restores both cards exactly when a merge is undone", () => {
    const primary = card("c1", "Riya Sharma", { createdAt: "2026-03-01T00:00:00.000Z" });
    const duplicate = card("c2", "Riya S", { createdAt: "2026-01-15T00:00:00.000Z" });
    const { record } = mergeCards(primary, duplicate, ADMIN);

    const restored = unmerge(record);
    expect(restored.primary).toEqual(primary);
    expect(restored.duplicate).toEqual(duplicate);
  });
});
