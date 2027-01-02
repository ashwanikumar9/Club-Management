/**
 * One search across everything, with filters.
 *
 * The question this exists to answer is the one a parent asks at a multi-event meet: "when does Riya
 * play next". Today that means guessing whether to open Players, Teams or the tournament page. One
 * box searching all of them, narrowed by sport or event, answers it in one step.
 *
 * Deliberately a plain substring match rather than fuzzy matching or an index. The corpus is one
 * organiser's events, not a web index, and a wrong fuzzy hit on a player's name is worse than no
 * hit: people look for someone they know is there.
 *
 * Nothing here touches contacts. Cards carry masked hints and the full values live in a separate
 * table, but search is the easiest place to accidentally build a contact lookup, so names only.
 */
import { kabaddiState } from "../kabaddi/engine";
import type { KabaddiMatch } from "../kabaddi/types";
import { khoKhoState } from "../khokho/engine";
import type { KhoKhoMatch } from "../khokho/types";
import { footballState } from "../football/engine";
import { footballResult } from "../football/result";
import type { FootballMatch } from "../football/types";
import { cricketState } from "../cricket/engine";
import { inningsScoreText } from "../cricket/summary";
import type { CricketMatch } from "../cricket/types";
import { athleticsState } from "../athletics/engine";
import type { AthleticsEvent } from "../athletics/types";
import { isFinished } from "../match/autoclose";
import { matchState } from "../rally/engine";
import type { Meet } from "../meet/types";
import type { PlayerCard } from "../players/cards";
import { SPORT_LABEL, type AnySport } from "../sports";
import type { Match } from "../rally/types";
import type { Team } from "../teams/teams";
import type { Tournament } from "../tournament/types";

export type ResultKind = "player" | "team" | "tournament" | "meet" | "match";

export interface SearchResult {
  id: string;
  kind: ResultKind;
  title: string;
  subtitle: string;
  href: string;
  sport?: AnySport;
}

export interface SearchIndex {
  matches: Match[];
  /** Kabaddi matches live in their own collection, so they arrive separately. */
  kabaddi?: KabaddiMatch[];
  khokho?: KhoKhoMatch[];
  football?: FootballMatch[];
  cricket?: CricketMatch[];
  athletics?: AthleticsEvent[];
  tournaments: Tournament[];
  meets: Meet[];
  teams: Team[];
  players: PlayerCard[];
}

export interface SearchQuery {
  text: string;
  sport?: AnySport | null;
  kind?: ResultKind | null;
  /** Narrows to one tournament, so a large meet can be searched on its own. */
  tournamentId?: string | null;
}

const LIMIT = 50;

const normalise = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");

interface Candidate extends SearchResult {
  /** Every sport it belongs to, for a player or a meet with more than one. */
  sports?: AnySport[];
  /** Every string the query may match against. Contacts are never in here. */
  haystack: string[];
  tournamentId?: string | null;
  live?: boolean;
}

function matchCandidates(matches: Match[]): Candidate[] {
  return candidatesFrom(matches, (match) => {
    const a = match.sides.A.name;
    const b = match.sides.B.name;
    const state = matchState(match);
    const open = match.status === "live";
    const live = open && !isFinished("matches", match, Date.now());
    const word = live ? "Live" : "Finished";
    const current = state.sets[state.currentSet];
    const score = current ? `${current.A}–${current.B}` : "";
    const subtitle = open
      ? `${word} · ${score}`
      : match.status === "closed"
        ? `Result · ${state.sets.map((s) => `${s.A}–${s.B}`).join(", ") || "no score"}`
        : "Upcoming";

    return {
      id: match.id,
      kind: "match" as const,
      title: `${a} v ${b}`,
      subtitle: `${SPORT_LABEL[match.sport] ?? match.sport} · ${subtitle}`,
      href: `/matches/${match.id}`,
      sport: match.sport,
      tournamentId: match.tournament?.id ?? null,
      live,
      haystack: [
        a,
        b,
        match.title,
        match.venue,
        ...match.sides.A.players.map((p) => p.name),
        ...match.sides.B.players.map((p) => p.name),
      ],
    };
  });
}

function kabaddiCandidates(matches: KabaddiMatch[]): Candidate[] {
  return candidatesFrom(matches, (match) => {
    const state = kabaddiState(match);
    const open = match.status === "live";
    const live = open && !isFinished("kabaddi", match, Date.now());
    const word = live ? "Live" : "Finished";
    const subtitle = open
      ? `${word} · ${state.score.A}–${state.score.B}`
      : match.status === "closed"
        ? `Result · ${state.score.A}–${state.score.B}`
        : "Upcoming";
    return {
      id: match.id,
      kind: "match" as const,
      title: `${match.sides.A.name} v ${match.sides.B.name}`,
      subtitle: `Kabaddi · ${subtitle}`,
      href: `/kabaddi/${match.id}`,
      sport: "kabaddi" as const,
      tournamentId: null,
      live,
      haystack: [
        match.sides.A.name,
        match.sides.B.name,
        match.title,
        match.venue,
        ...match.sides.A.players.map((p) => p.name),
        ...match.sides.B.players.map((p) => p.name),
      ],
    };
  });
}

function khoKhoCandidates(matches: KhoKhoMatch[]): Candidate[] {
  return candidatesFrom(matches, (match) => {
    const state = khoKhoState(match);
    const open = match.status === "live";
    const live = open && !isFinished("khokho", match, Date.now());
    const word = live ? "Live" : "Finished";
    const subtitle = open
      ? `${word} · ${state.score.A}–${state.score.B}`
      : match.status === "closed"
        ? `Result · ${state.score.A}–${state.score.B}`
        : "Upcoming";
    return {
      id: match.id,
      kind: "match" as const,
      title: `${match.sides.A.name} v ${match.sides.B.name}`,
      subtitle: `Kho-kho · ${subtitle}`,
      href: `/khokho/${match.id}`,
      sport: "kho_kho" as const,
      tournamentId: match.tournament?.id ?? null,
      live,
      haystack: [
        match.sides.A.name,
        match.sides.B.name,
        match.title,
        match.venue,
        ...match.sides.A.players.map((p) => p.name),
        ...match.sides.B.players.map((p) => p.name),
      ],
    };
  });
}

/**
 * Athletics in search.
 *
 * Searched by event name, venue and every athlete in the field — at a school meet "Asha" is how
 * somebody looks for the race she ran, not "Under-16 girls' 200m heat 2".
 */
function athleticsCandidates(events: AthleticsEvent[]): Candidate[] {
  return candidatesFrom(events, (event) => {
    const state = athleticsState(event);
    const open = event.status === "live";
    const live = open && !isFinished("athletics", event, Date.now());
    const word = live ? "Live" : "Finished";
    const winner = state.overall.find((p) => p.place === 1);
    const subtitle = open
      ? word
      : event.status === "closed"
        ? winner
          ? `Result · ${winner.name} ${winner.mark}`
          : "Result"
        : "Upcoming";
    return {
      id: event.id,
      kind: "match" as const,
      title: event.name,
      subtitle: `Athletics · ${subtitle}`,
      href: `/athletics/${event.id}`,
      sport: "athletics" as const,
      tournamentId: null,
      live,
      haystack: [event.name, event.venue, ...event.athletes.map((a) => a.name), ...event.athletes.map((a) => a.club ?? "")],
    };
  });
}

function cricketCandidates(matches: CricketMatch[]): Candidate[] {
  return candidatesFrom(matches, (match) => {
    const state = cricketState(match);
    const open = match.status === "live";
    const live = open && !isFinished("cricket", match, Date.now());
    const word = live ? "Live" : "Finished";
    // A cricket score is not a number, so the subtitle carries the innings line: "128/4 (14.2)"
    // tells a searcher where the match is in a way that "128" on its own does not.
    const current = state.current;
    const subtitle = open
      ? `${word} · ${current ? inningsScoreText(current) : "not started"}`
      : match.status === "closed"
        ? `Result · ${state.status}`
        : "Upcoming";
    return {
      id: match.id,
      kind: "match" as const,
      title: `${match.sides.A.name} v ${match.sides.B.name}`,
      subtitle: `Cricket · ${subtitle}`,
      href: `/cricket/${match.id}`,
      sport: "cricket" as const,
      tournamentId: match.tournament?.id ?? null,
      live,
      haystack: [
        match.sides.A.name,
        match.sides.B.name,
        match.title,
        match.venue,
        ...match.sides.A.players.map((p) => p.name),
        ...match.sides.B.players.map((p) => p.name),
      ],
    };
  });
}

function footballCandidates(matches: FootballMatch[]): Candidate[] {
  return candidatesFrom(matches, (match) => {
    const state = footballState(match);
    const open = match.status === "live";
    const live = open && !isFinished("football", match, Date.now());
    const word = live ? "Live" : "Finished";
    // A closed football match shows its full result, penalties and all: "2–2 (Patna won 4–3 on
    // penalties)" is the thing a searcher is looking for, and "2–2" alone would read as unfinished.
    const subtitle = open
      ? `${word} · ${state.score.A}–${state.score.B}`
      : match.status === "closed"
        ? `Result · ${footballResult(match, state).text}`
        : "Upcoming";
    return {
      id: match.id,
      kind: "match" as const,
      title: `${match.sides.A.name} v ${match.sides.B.name}`,
      subtitle: `Football · ${subtitle}`,
      href: `/football/${match.id}`,
      sport: "football" as const,
      tournamentId: match.tournament?.id ?? null,
      live,
      haystack: [
        match.sides.A.name,
        match.sides.B.name,
        match.title,
        match.venue,
        ...match.sides.A.players.map((p) => p.name),
        ...match.sides.B.players.map((p) => p.name),
      ],
    };
  });
}

/**
 * Builds one candidate per document, dropping any document that cannot be read.
 *
 * A row that reaches the browser is not guaranteed to be well formed. It may predate a field, have
 * been written by a newer version of the app, or be half-built. Search is a read-only convenience,
 * so an unreadable row should cost that row and nothing more. Before this, one malformed document
 * threw while the index was being built and the entire search page rendered blank — a page the
 * person cannot even use to find their way out.
 */
function candidatesFrom<T>(items: T[], build: (item: T) => Candidate): Candidate[] {
  const out: Candidate[] = [];
  for (const item of items) {
    try {
      const candidate = build(item);
      // Building can succeed and still produce something unusable — a record with no name gives a
      // candidate with no title, which survives construction and then throws when results are
      // sorted. Catching only the throw was not enough: the page still went blank, just later.
      // A result nobody can read is no loss, so drop it here where the damage stops at one row.
      if (typeof candidate.title === "string" && candidate.title.trim() !== "") out.push(candidate);
    } catch {
      // Skip this document only.
    }
  }
  return out;
}

function buildCandidates(index: SearchIndex): Candidate[] {
  const players: Candidate[] = candidatesFrom(
    // A card the player chose to hide stays out of search, as it does out of the directory.
    index.players.filter((card) => !card.hidden),
    (card) => ({
      id: card.id,
      kind: "player",
      title: card.name,
      subtitle: [card.club, card.sports.map((s) => SPORT_LABEL[s] ?? s).join(", ")].filter(Boolean).join(" · ") || "Player",
      href: `/players/${card.id}`,
      sport: card.sports[0],
      sports: card.sports,
      haystack: [card.name, card.club ?? ""],
    }),
  );

  const teams: Candidate[] = candidatesFrom(index.teams, (t) => ({
    id: t.id,
    kind: "team",
    title: t.name,
    subtitle: [SPORT_LABEL[t.sport] ?? t.sport, t.city].filter(Boolean).join(" · "),
    href: `/teams/${t.id}`,
    sport: t.sport,
    haystack: [t.name, t.city, ...t.players.map((p) => p.name)],
  }));

  const tournaments: Candidate[] = candidatesFrom(index.tournaments, (t) => ({
    id: t.id,
    kind: "tournament",
    title: t.name,
    subtitle: [SPORT_LABEL[t.sport] ?? t.sport, t.venue, t.startDate].filter(Boolean).join(" · "),
    href: `/tournaments/${t.id}`,
    sport: t.sport,
    tournamentId: t.id,
    haystack: [t.name, t.venue, ...t.entries.map((e) => e.name)],
  }));

  const meets: Candidate[] = candidatesFrom(index.meets, (m) => ({
    id: m.id,
    kind: "meet",
    title: m.name,
    subtitle: [m.venue, m.city, m.startDate].filter(Boolean).join(" · "),
    href: `/meets/${m.id}`,
    sports: m.events.map((e) => e.sport),
    haystack: [m.name, m.venue, m.city],
  }));

  return [
    ...players,
    ...teams,
    ...tournaments,
    ...meets,
    ...matchCandidates(index.matches),
    ...kabaddiCandidates(index.kabaddi ?? []),
    ...khoKhoCandidates(index.khokho ?? []),
    ...footballCandidates(index.football ?? []),
    ...cricketCandidates(index.cricket ?? []),
    ...athleticsCandidates(index.athletics ?? []),
  ];
}

/**
 * Rank, lowest first.
 *
 * A live match outranks everything, because during an event that is nearly always what the person
 * wants. Then a title that starts with the query, then one that contains it, then a match somewhere
 * deeper in the record (a squad member, a venue).
 */
function rank(candidate: Candidate, query: string): number | null {
  if (!query) return candidate.live ? 0 : 5;

  const title = normalise(candidate.title);
  if (title.startsWith(query)) return candidate.live ? 0 : 1;
  if (title.includes(query)) return candidate.live ? 0 : 2;

  const words = title.split(" ");
  if (words.some((word) => word.startsWith(query))) return candidate.live ? 0 : 3;

  if (candidate.haystack.some((value) => normalise(value).includes(query))) return candidate.live ? 0 : 4;
  return null;
}

export function search(index: SearchIndex, query: SearchQuery): SearchResult[] {
  const text = normalise(query.text);

  const scored = buildCandidates(index)
    .filter((c) => !query.kind || c.kind === query.kind)
    .filter((c) => !query.sport || c.sport === query.sport || !!c.sports?.includes(query.sport))
    .filter((c) => !query.tournamentId || c.tournamentId === query.tournamentId)
    .map((c) => ({ c, score: rank(c, text) }))
    .filter((entry): entry is { c: Candidate; score: number } => entry.score !== null)
    .sort((a, b) => a.score - b.score || a.c.title.localeCompare(b.c.title));

  return scored.slice(0, LIMIT).map(({ c }) => ({
    id: c.id,
    kind: c.kind,
    title: c.title,
    subtitle: c.subtitle,
    href: c.href,
    sport: c.sport,
  }));
}
