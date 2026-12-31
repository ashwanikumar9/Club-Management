/**
 * The three ways a schedule contradicts itself.
 *
 * A draw written on paper gets these wrong constantly, and the person who finds out is a team
 * standing on the wrong court at ten o'clock. The app knows every fixture's time, court and
 * referee, so it can say so while the organiser is still typing rather than on the morning.
 *
 * What counts as a clash is deliberately narrow: two fixtures at the same minute. No guessing at
 * how long a kabaddi match takes or how far apart two grounds are — a warning that fires on a
 * guess is one organisers learn to ignore, and then the real ones go unread too.
 */
import { isByeFixture, resolveSides, type Data } from "./engine";
import type { Fixture, Tournament } from "./types";

export type ClashKind = "entry" | "court" | "referee";

export interface Clash {
  kind: ClashKind;
  /** The team, court or official that is in two places. */
  subject: string;
  /** When, as the fixtures have it: "2026-12-20 10:30". */
  when: string;
  /** The fixtures involved, always two or more. */
  fixtureIds: string[];
  /** One sentence an organiser can act on. */
  text: string;
}

/** Fixtures that are actually at a stated minute: an unscheduled one cannot clash with anything. */
function scheduled(t: Tournament): Fixture[] {
  return t.fixtures.filter((f) => !isByeFixture(f) && f.schedule?.time);
}

const slotOf = (f: Fixture) => `${f.schedule?.date ?? "undated"} ${f.schedule?.time}`;

/** Groups fixtures by slot and then by whatever key the caller cares about. */
function collide(
  fixtures: Fixture[],
  keys: (f: Fixture) => { key: string; label: string }[],
): Map<string, { label: string; when: string; fixtures: Fixture[] }> {
  const buckets = new Map<string, { label: string; when: string; fixtures: Fixture[] }>();
  for (const f of fixtures) {
    const when = slotOf(f);
    for (const { key, label } of keys(f)) {
      const id = `${when}|${key}`;
      const bucket = buckets.get(id) ?? { label, when, fixtures: [] };
      bucket.fixtures.push(f);
      buckets.set(id, bucket);
    }
  }
  for (const [id, bucket] of buckets) if (bucket.fixtures.length < 2) buckets.delete(id);
  return buckets;
}

/** The whole schedule's contradictions, in the order an organiser would fix them. */
export function findClashes(t: Tournament, data: Data): Clash[] {
  const fixtures = scheduled(t);
  const out: Clash[] = [];
  const name = (id?: string) => t.entries.find((e) => e.id === id)?.name;

  // A team in two matches at once. The worst of the three: nobody can play it, and it usually
  // means a round-robin was written out without checking who was already down for that slot.
  for (const bucket of collide(fixtures, (f) => {
    const { a, b } = resolveSides(f, t.fixtures, data);
    // A knockout side that is still "winner of QF1" names no team yet, so it cannot clash.
    return [a, b].filter((id): id is string => !!id).map((id) => ({ key: id, label: name(id) ?? id }));
  }).values()) {
    out.push({
      kind: "entry",
      subject: bucket.label,
      when: bucket.when,
      fixtureIds: bucket.fixtures.map((f) => f.id),
      text: `${bucket.label} are down for ${bucket.fixtures.length} matches at ${bucket.when.split(" ")[1]}.`,
    });
  }

  for (const bucket of collide(fixtures, (f) =>
    f.schedule?.court ? [{ key: f.schedule.court.toLowerCase(), label: f.schedule.court }] : [],
  ).values()) {
    out.push({
      kind: "court",
      subject: bucket.label,
      when: bucket.when,
      fixtureIds: bucket.fixtures.map((f) => f.id),
      text: `${bucket.label} has ${bucket.fixtures.length} matches on it at ${bucket.when.split(" ")[1]}.`,
    });
  }

  for (const bucket of collide(fixtures, (f) =>
    (f.schedule?.referees ?? []).map((r) => ({ key: r.trim().toLowerCase(), label: r.trim() })),
  ).values()) {
    out.push({
      kind: "referee",
      subject: bucket.label,
      when: bucket.when,
      fixtureIds: bucket.fixtures.map((f) => f.id),
      text: `${bucket.label} is refereeing ${bucket.fixtures.length} matches at ${bucket.when.split(" ")[1]}.`,
    });
  }

  const order: ClashKind[] = ["entry", "court", "referee"];
  return out.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.when.localeCompare(b.when));
}

/** The clashes one fixture is part of, for the warning on its own card. */
export function clashesFor(clashes: Clash[], fixtureId: string): Clash[] {
  return clashes.filter((c) => c.fixtureIds.includes(fixtureId));
}

/**
 * What a fixture about to be added would collide with.
 *
 * Checked before it exists, so the organiser can change the time while the form is still open
 * rather than adding it and reading a warning afterwards.
 */
export function clashesIfAdded(
  t: Tournament,
  data: Data,
  proposed: { a: string; b: string; date?: string; time?: string; court?: string; referees?: string[] },
): Clash[] {
  if (!proposed.time) return [];
  const probe: Fixture = {
    id: "__probe__",
    stage: "group",
    round: 0,
    index: 0,
    a: { type: "entry", entryId: proposed.a },
    b: { type: "entry", entryId: proposed.b },
    schedule: { date: proposed.date, time: proposed.time, court: proposed.court, referees: proposed.referees },
  };
  const withProbe = { ...t, fixtures: [...t.fixtures, probe] };
  return findClashes(withProbe, data).filter((c) => c.fixtureIds.includes("__probe__"));
}
