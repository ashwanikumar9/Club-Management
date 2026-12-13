/**
 * Duplicate detection and merging of player cards (requirement B5).
 *
 * Cards are keyed on a contact, so the same person arrives twice routinely: once created by an
 * organiser from a mobile number, once created by the player from an email. Left alone, their record
 * splits in half and the career profile — the thing that makes the product sticky — stops being true.
 *
 * Two rules shape this module. Nothing merges automatically, because a wrong merge joins two real
 * people's records. And every merge is reversible, because the alternative is an unrecoverable mistake
 * on a profile a federation may be relying on.
 */
import type { ContactRow, PlayerCard } from "../players/cards";
import type { LedgerRows } from "../ledger/projection";

export type Confidence = "high" | "medium" | "low";

export interface Candidate {
  primaryId: string;
  duplicateId: string;
  confidence: Confidence;
  reason: string;
}

export interface MergeRecord {
  primaryId: string;
  duplicateId: string;
  by: string;
  at: string;
  /** Full copies, so an unmerge restores exactly what was there rather than an approximation. */
  primaryBefore: PlayerCard;
  duplicateBefore: PlayerCard;
}

const normaliseName = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

/** The older card wins, so the surviving profile keeps the longer history and the earlier id. */
function olderFirst(a: PlayerCard, b: PlayerCard): [PlayerCard, PlayerCard] {
  return (a.createdAt ?? "") <= (b.createdAt ?? "") ? [a, b] : [b, a];
}

/**
 * Proposes merges. Never performs one: the return value is a list for a human to confirm.
 *
 * A shared contact is near-certain, since a contact is how a person proves who they are. An identical
 * name is a weak signal on its own — "Rahul Kumar" is not one person — so it is offered at low
 * confidence and should be shown with enough context for someone to judge.
 */
export function duplicateCandidates(cards: PlayerCard[], contacts: ContactRow[]): Candidate[] {
  const found = new Map<string, Candidate>();
  const key = (a: string, b: string) => [a, b].sort().join("|");

  const byContact = new Map<string, string[]>();
  for (const row of contacts) {
    const list = byContact.get(row.contact) ?? [];
    if (!list.includes(row.playerId)) list.push(row.playerId);
    byContact.set(row.contact, list);
  }
  const cardById = new Map(cards.map((c) => [c.id, c]));

  for (const [contact, ids] of byContact) {
    for (let i = 0; i < ids.length; i += 1) {
      for (let j = i + 1; j < ids.length; j += 1) {
        const a = cardById.get(ids[i]);
        const b = cardById.get(ids[j]);
        if (!a || !b) continue;
        const [primary, duplicate] = olderFirst(a, b);
        found.set(key(a.id, b.id), {
          primaryId: primary.id,
          duplicateId: duplicate.id,
          confidence: "high",
          reason: `Both cards list the contact ${contact}.`,
        });
      }
    }
  }

  for (let i = 0; i < cards.length; i += 1) {
    for (let j = i + 1; j < cards.length; j += 1) {
      const a = cards[i];
      const b = cards[j];
      if (found.has(key(a.id, b.id))) continue;
      if (normaliseName(a.name) !== normaliseName(b.name)) continue;
      const [primary, duplicate] = olderFirst(a, b);
      found.set(key(a.id, b.id), {
        primaryId: primary.id,
        duplicateId: duplicate.id,
        confidence: "low",
        reason: `Both cards are named "${a.name}". Names repeat, so check before merging.`,
      });
    }
  }

  return [...found.values()];
}

type Owned = PlayerCard & { ownedBy?: string };

/**
 * Merges the duplicate into the primary.
 *
 * Refused when both cards have been claimed by different signed-in people: that is two people, or a
 * dispute, and either way it is not something to resolve silently.
 */
export function mergeCards(primary: PlayerCard, duplicate: PlayerCard, by: string): { card: PlayerCard; record: MergeRecord } {
  if (primary.id === duplicate.id) {
    throw new Error("A card cannot be merged into itself.");
  }
  const a = primary as Owned;
  const b = duplicate as Owned;
  if (a.ownedBy && b.ownedBy && a.ownedBy !== b.ownedBy) {
    throw new Error("These cards are owned by two different people. Ask them which one to keep.");
  }

  const record: MergeRecord = {
    primaryId: primary.id,
    duplicateId: duplicate.id,
    by,
    at: new Date().toISOString(),
    primaryBefore: structuredClone(primary),
    duplicateBefore: structuredClone(duplicate),
  };

  const earliest = [primary.createdAt, duplicate.createdAt].filter(Boolean).sort()[0];
  const card: PlayerCard = {
    ...primary,
    createdAt: earliest ?? primary.createdAt,
    sports: [...new Set([...(primary.sports ?? []), ...(duplicate.sports ?? [])])],
    // The primary's own details win; the duplicate only fills gaps.
    name: primary.name || duplicate.name,
  };
  if (!a.ownedBy && b.ownedBy) (card as Owned).ownedBy = b.ownedBy;

  return { card, record };
}

/** Restores both cards exactly as they were before the merge. */
export function unmerge(record: MergeRecord): { primary: PlayerCard; duplicate: PlayerCard } {
  return {
    primary: structuredClone(record.primaryBefore),
    duplicate: structuredClone(record.duplicateBefore),
  };
}

/**
 * Rewrites the duplicate's card id in projected rows so the merged career is whole.
 *
 * Rows are returned as new objects rather than edited in place: the originals may be a cached
 * projection, and silently rewriting a cache is how two parts of a page come to disagree.
 */
export function remapCardId(rowsList: LedgerRows[], record: MergeRecord): LedgerRows[] {
  const from = record.duplicateId;
  const to = record.primaryId;
  const swap = (id: string) => (id === from ? to : id);

  return rowsList.map((rows) => ({
    match: rows.match,
    sides: rows.sides.map((side) => ({ ...side, cardIds: side.cardIds.map(swap) })),
    points: rows.points.map((point) => ({
      ...point,
      actorCardId: point.actorCardId === from ? to : point.actorCardId,
    })),
    players: rows.players.map((player) => ({ ...player, cardId: swap(player.cardId) })),
  }));
}
