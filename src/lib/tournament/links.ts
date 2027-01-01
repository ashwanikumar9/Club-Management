import type { Data } from "./engine";
import type { Fixture } from "./types";

/**
 * Where the match behind a fixture lives.
 *
 * Each sport family has its own collection and its own id field on the fixture. That used to be
 * written out by hand wherever a fixture met its match, and every place that forgot one failed
 * without saying so: results in four of the sports never reached the bracket, so a kabaddi, kho-kho,
 * football or cricket knockout stopped at its first round. This table is the one list; anything
 * that follows a fixture to its match goes through it.
 */
export const FIXTURE_LINKS = [
  { field: "matchId", docs: "matches", path: "/matches" },
  { field: "tieId", docs: "ties", path: "/ties" },
  { field: "kabaddiId", docs: "kabaddi", path: "/kabaddi" },
  { field: "khoKhoId", docs: "khokho", path: "/khokho" },
  { field: "footballId", docs: "football", path: "/football" },
  { field: "cricketId", docs: "cricket", path: "/cricket" },
] as const;

export type FixtureDocs = (typeof FIXTURE_LINKS)[number]["docs"];

export interface FixtureLink {
  docs: FixtureDocs;
  id: string;
  /** The public page of the match. */
  href: string;
}

/** The match or tie played for a fixture, once it has been made. */
export function fixtureLink(f: Fixture): FixtureLink | undefined {
  for (const link of FIXTURE_LINKS) {
    const id = f[link.field];
    if (id) return { docs: link.docs, id, href: `${link.path}/${id}` };
  }
  return undefined;
}

/** The same, only when the document is actually here. */
export function fixtureDoc(f: Fixture, data: Data): { link: FixtureLink; doc: { id: string } } | undefined {
  const link = fixtureLink(f);
  const doc = link && data[link.docs]?.[link.id];
  return link && doc ? { link, doc } : undefined;
}
