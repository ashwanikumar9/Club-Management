/**
 * Kabaddi, kho-kho, football and cricket matches, flattened into the one shape the home list draws.
 *
 * Each sport keeps its own collection and its own engine, which is right — but a viewer opening
 * the app does not care which collection a match lives in, and until this existed the home page
 * listed only the rally sports, so three of the six were invisible unless you knew the URL.
 */
import { footballState } from "./football/engine";
import { footballHeadline } from "./football/result";
import type { FootballMatch } from "./football/types";
import { cricketState } from "./cricket/engine";
import { inningsScoreText } from "./cricket/summary";
import type { CricketMatch } from "./cricket/types";
import { kabaddiState } from "./kabaddi/engine";
import { kabaddiResultText } from "./kabaddi/summary";
import type { KabaddiMatch } from "./kabaddi/types";
import { khoKhoState } from "./khokho/engine";
import { khoKhoResultText } from "./khokho/summary";
import type { KhoKhoMatch } from "./khokho/types";
import { isFinished } from "./match/autoclose";
import type { AnySport } from "./sports";

export interface TeamCardMatch {
  id: string;
  sport: AnySport;
  href: string;
  label?: string;
  status: "scheduled" | "live" | "closed";
  /** Play is over and nobody has closed it yet. */
  finished?: boolean;
  /**
   * `score` is the number the card compares and colours by. `detail` is for a sport whose score is
   * not a number — cricket's "164/6 (18.2)" — where the bare runs would hide how long it took.
   */
  sides: {
    A: { name: string; score: number; detail?: string };
    B: { name: string; score: number; detail?: string };
  };
  winner: "A" | "B" | null;
  note?: string;
  /** Used only for ordering the lists; never shown. */
  createdAt: string;
  /** Matches inside a tournament are reached through it, not from the home list. */
  inEvent: boolean;
}

export function kabaddiCards(matches: KabaddiMatch[], now: number): TeamCardMatch[] {
  return matches.map((m) => {
    const state = kabaddiState(m);
    const finished = isFinished("kabaddi", m, now);
    return {
      id: m.id,
      sport: "kabaddi" as const,
      href: `/kabaddi/${m.id}`,
      label: m.tournament?.label,
      status: m.status,
      finished,
      sides: {
        A: { name: m.sides.A.name, score: state.score.A },
        B: { name: m.sides.B.name, score: state.score.B },
      },
      winner: state.winner,
      note: m.status === "closed" || finished ? kabaddiResultText(m, state) : undefined,
      createdAt: m.createdAt,
      inEvent: !!m.tournament,
    };
  });
}

export function khoKhoCards(matches: KhoKhoMatch[], now: number): TeamCardMatch[] {
  return matches.map((m) => {
    const state = khoKhoState(m);
    const finished = isFinished("khokho", m, now);
    return {
      id: m.id,
      sport: "kho_kho" as const,
      href: `/khokho/${m.id}`,
      label: m.tournament?.label,
      status: m.status,
      finished,
      sides: {
        A: { name: m.sides.A.name, score: state.score.A },
        B: { name: m.sides.B.name, score: state.score.B },
      },
      winner: state.winner,
      note: m.status === "closed" || finished ? khoKhoResultText(m, state) : undefined,
      createdAt: m.createdAt,
      inEvent: !!m.tournament,
    };
  });
}

export function footballCards(matches: FootballMatch[], now: number): TeamCardMatch[] {
  return matches.map((m) => {
    const state = footballState(m);
    const finished = isFinished("football", m, now);
    return {
      id: m.id,
      sport: "football" as const,
      href: `/football/${m.id}`,
      label: m.tournament?.label,
      status: m.status,
      finished,
      sides: {
        A: { name: m.sides.A.name, score: state.score.A },
        B: { name: m.sides.B.name, score: state.score.B },
      },
      // A shootout win is still a draw on the scoreline, which is why the note carries the brackets.
      winner: state.winner,
      note: m.status === "closed" || finished ? footballHeadline(m, state) : undefined,
      createdAt: m.createdAt,
      inEvent: !!m.tournament,
    };
  });
}

/**
 * Cricket cards.
 *
 * The one sport whose "score" is not a number: 164/6 off 18.2 cannot be compared as an integer, so
 * the card carries the innings line as text and leaves the numeric score as the runs, which is what
 * the list sorts and colours by.
 */
export function cricketCards(matches: CricketMatch[], now: number): TeamCardMatch[] {
  return matches.map((m) => {
    const state = cricketState(m);
    const line = (side: "A" | "B") => {
      const innings = state.innings.find((i) => i.battingSide === side);
      // "0" for a side that has not batted reads as all out for nothing.
      return innings ? inningsScoreText(innings) : m.status === "scheduled" ? "" : "Yet to bat";
    };
    const runs = (side: "A" | "B") =>
      state.innings.filter((i) => i.battingSide === side).reduce((n, i) => n + i.runs, 0);
    return {
      id: m.id,
      sport: "cricket" as const,
      href: `/cricket/${m.id}`,
      label: m.tournament?.label,
      status: m.status,
      finished: isFinished("cricket", m, now),
      sides: {
        A: { name: m.sides.A.name, score: runs("A"), detail: line("A") },
        B: { name: m.sides.B.name, score: runs("B"), detail: line("B") },
      },
      winner: state.winner,
      note: m.status === "closed" || state.complete ? state.status : undefined,
      createdAt: m.createdAt,
      inEvent: !!m.tournament,
    };
  });
}

/** Every team-sport match, newest first, ready for the home list. */
/** `now` decides whether the last clock has run out. */
export function allTeamCards(input: {
  kabaddi?: Record<string, KabaddiMatch> | null;
  khokho?: Record<string, KhoKhoMatch> | null;
  football?: Record<string, FootballMatch> | null;
  cricket?: Record<string, CricketMatch> | null;
}, now: number): TeamCardMatch[] {
  return [
    ...kabaddiCards(Object.values(input.kabaddi ?? {}), now),
    ...khoKhoCards(Object.values(input.khokho ?? {}), now),
    ...footballCards(Object.values(input.football ?? {}), now),
    ...cricketCards(Object.values(input.cricket ?? {}), now),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
