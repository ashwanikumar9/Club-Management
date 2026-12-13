/**
 * Shareable result artifacts (requirement A7).
 *
 * This is the growth loop: the thing an organiser actually wants to send to a WhatsApp group. It is
 * also the one module where a privacy mistake travels, because its whole purpose is to leave the app.
 * Nothing here may carry a contact: player cards hold mobile numbers and emails, the organiser is
 * identified by one, and none of them belong in a message forwarded to a group of strangers.
 */
import { matchState } from "../rally/engine";
import type { Match, SideKey } from "../rally/types";

export interface ShareOptions {
  /** Public link to the match, appended when supplied. */
  url?: string;
}

export interface ResultCardSide {
  name: string;
  players: string[];
}

export interface ResultCard {
  matchId: string;
  sport: string;
  format: string;
  context: string;
  sides: ResultCardSide[];
  sets: { A: number; B: number }[];
  winnerSide: SideKey | null;
  winnerName: string | null;
  status: Match["status"];
  outcomeType: string | null;
}

const SPORT_LABEL: Record<string, string> = {
  badminton: "Badminton",
  table_tennis: "Table Tennis",
  volleyball: "Volleyball",
};

function setLine(match: Match): string {
  return matchState(match)
    .sets.map((set) => `${set.A}-${set.B}`)
    .join(", ");
}

function sideName(match: Match, side: SideKey): string {
  return match.sides[side].name;
}

/**
 * A short plain-text summary, sized for a WhatsApp preview.
 *
 * Capped well under the length a preview truncates at, because a result cut off mid-score is worse
 * than a terse one.
 */
export function shareText(match: Match, options: ShareOptions = {}): string {
  const state = matchState(match);
  const sport = SPORT_LABEL[match.sport] ?? match.sport;
  const a = sideName(match, "A");
  const b = sideName(match, "B");
  const url = options.url ? `\n${options.url}` : "";

  if (match.outcome?.type === "walkover") {
    const winner = match.outcome.winner ? sideName(match, match.outcome.winner) : a;
    return `${sport}: ${winner} advances — walkover.${url}`;
  }
  if (match.outcome?.type === "retired") {
    const winner = match.outcome.winner ? sideName(match, match.outcome.winner) : a;
    return `${sport}: ${winner} wins — opponent retired. ${setLine(match)}${url}`;
  }
  if (match.outcome?.type === "no_result") {
    return `${sport}: ${a} v ${b} — no result.${url}`;
  }

  if (match.status !== "closed") {
    const current = state.sets[state.currentSet];
    const score = current ? `${current.A}-${current.B}` : "0-0";
    return `${sport} live: ${a} v ${b} — ${score} (game ${state.currentSet + 1}).${url}`;
  }

  const winner = state.winner ? sideName(match, state.winner) : null;
  const loser = state.winner ? sideName(match, state.winner === "A" ? "B" : "A") : null;
  if (!winner) return `${sport}: ${a} v ${b} — ${setLine(match)}.${url}`;
  return `${sport}: ${winner} beat ${loser} ${setLine(match)}.${url}`;
}

/**
 * Data for the rendered result image.
 *
 * Deliberately a plain serialisable object rather than an image: rendering belongs to whatever draws
 * the card, and keeping this as data means the same payload can feed an image, an OG tag or a page.
 */
export function resultCardPayload(match: Match): ResultCard {
  const state = matchState(match);
  const winner = state.winner ?? match.outcome?.winner ?? null;

  return {
    matchId: match.id,
    sport: match.sport,
    format: match.format,
    // The title and venue are organiser-authored text, not contacts, so they are safe to show.
    context: [match.tournament?.label, match.title, match.venue].filter(Boolean).join(" · "),
    sides: (["A", "B"] as SideKey[]).map((side) => ({
      name: match.sides[side].name,
      players: match.sides[side].players.map((p) => p.name),
    })),
    sets: state.sets.map((set) => ({ A: set.A, B: set.B })),
    winnerSide: winner,
    winnerName: winner ? sideName(match, winner) : null,
    status: match.status,
    outcomeType: match.outcome?.type ?? null,
  };
}

export interface StandingsRow {
  name: string;
  played: number;
  won: number;
  points: number;
}

/** A points table as text, for pasting into a group chat. */
export function standingsShareText(tournamentName: string, table: StandingsRow[], options: ShareOptions = {}): string {
  const lines = table
    .slice(0, 12)
    .map((row, i) => `${i + 1}. ${row.name} — ${row.won}/${row.played}, ${row.points} pts`);
  const url = options.url ? `\n${options.url}` : "";
  return `${tournamentName}\n${lines.join("\n")}${url}`;
}
