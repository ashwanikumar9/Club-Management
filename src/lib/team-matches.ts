/**
 * Kabaddi, kho-kho and football matches, flattened into the one shape the home list draws.
 *
 * Each sport keeps its own collection and its own engine, which is right — but a viewer opening
 * the app does not care which collection a match lives in, and until this existed the home page
 * listed only the rally sports, so three of the six were invisible unless you knew the URL.
 */
import { footballState } from "./football/engine";
import { footballResult } from "./football/result";
import type { FootballMatch } from "./football/types";
import { kabaddiState } from "./kabaddi/engine";
import { kabaddiResultText } from "./kabaddi/summary";
import type { KabaddiMatch } from "./kabaddi/types";
import { khoKhoState } from "./khokho/engine";
import { khoKhoResultText } from "./khokho/summary";
import type { KhoKhoMatch } from "./khokho/types";
import type { AnySport } from "./sports";

export interface TeamCardMatch {
  id: string;
  sport: AnySport;
  href: string;
  label?: string;
  status: "scheduled" | "live" | "closed";
  sides: { A: { name: string; score: number }; B: { name: string; score: number } };
  winner: "A" | "B" | null;
  note?: string;
  /** Used only for ordering the lists; never shown. */
  createdAt: string;
  /** Matches inside a tournament are reached through it, not from the home list. */
  inEvent: boolean;
}

export function kabaddiCards(matches: KabaddiMatch[]): TeamCardMatch[] {
  return matches.map((m) => {
    const state = kabaddiState(m);
    return {
      id: m.id,
      sport: "kabaddi" as const,
      href: `/kabaddi/${m.id}`,
      label: m.tournament?.label,
      status: m.status,
      sides: {
        A: { name: m.sides.A.name, score: state.score.A },
        B: { name: m.sides.B.name, score: state.score.B },
      },
      winner: state.winner,
      note: m.status === "closed" ? kabaddiResultText(m, state) : undefined,
      createdAt: m.createdAt,
      inEvent: !!m.tournament,
    };
  });
}

export function khoKhoCards(matches: KhoKhoMatch[]): TeamCardMatch[] {
  return matches.map((m) => {
    const state = khoKhoState(m);
    return {
      id: m.id,
      sport: "kho_kho" as const,
      href: `/khokho/${m.id}`,
      label: m.tournament?.label,
      status: m.status,
      sides: {
        A: { name: m.sides.A.name, score: state.score.A },
        B: { name: m.sides.B.name, score: state.score.B },
      },
      winner: state.winner,
      note: m.status === "closed" ? khoKhoResultText(m, state) : undefined,
      createdAt: m.createdAt,
      inEvent: !!m.tournament,
    };
  });
}

export function footballCards(matches: FootballMatch[]): TeamCardMatch[] {
  return matches.map((m) => {
    const state = footballState(m);
    const result = footballResult(m, state);
    return {
      id: m.id,
      sport: "football" as const,
      href: `/football/${m.id}`,
      label: m.tournament?.label,
      status: m.status,
      sides: {
        A: { name: m.sides.A.name, score: state.score.A },
        B: { name: m.sides.B.name, score: state.score.B },
      },
      // A shootout win is still a draw on the scoreline, which is why the note carries the brackets.
      winner: state.winner,
      note: m.status === "closed" ? result.text : undefined,
      createdAt: m.createdAt,
      inEvent: !!m.tournament,
    };
  });
}

/** Every team-sport match, newest first, ready for the home list. */
export function allTeamCards(input: {
  kabaddi?: Record<string, KabaddiMatch> | null;
  khokho?: Record<string, KhoKhoMatch> | null;
  football?: Record<string, FootballMatch> | null;
}): TeamCardMatch[] {
  return [
    ...kabaddiCards(Object.values(input.kabaddi ?? {})),
    ...khoKhoCards(Object.values(input.khokho ?? {})),
    ...footballCards(Object.values(input.football ?? {})),
  ].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
