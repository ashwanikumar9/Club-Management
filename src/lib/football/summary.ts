/**
 * The football match reduced to what changed it, and the numbers a match report quotes.
 *
 * Derived from the same event log as everything else: nothing here is stored. The split between
 * this and the commentary is the split every match page makes — commentary is every line, summary
 * is the goals, the cards, the substitutions and the staging posts.
 */
import { activeEvents, footballState, type FootballState } from "./engine";
import { footballResult } from "./result";
import { matchMinute, periodKind, periodLabel, periodsInMatch } from "./rules";
import { matchPlayerStats } from "./stats";
import type { FootballMatch, FootballSide } from "./types";

export interface FootballSummaryEvent {
  id: string;
  when: string;
  text: string;
  side: FootballSide;
  mark: string;
  score: string;
  big: boolean;
}

const nameOf = (match: FootballMatch, side: FootballSide, id?: string) =>
  match.sides[side].players.find((p) => p.id === id)?.name;

/** Goals, cards and substitutions, oldest first, the way a report is read. */
export function footballSummaryEvents(match: FootballMatch): FootballSummaryEvent[] {
  const out: FootballSummaryEvent[] = [];
  const score: Record<FootballSide, number> = { A: 0, B: 0 };
  // Yellows are counted as the walk proceeds: the second one is the sending-off, and only reading
  // forwards can tell which of a player's cards that was.
  const yellows = new Map<string, number>();

  for (const e of activeEvents(match.events)) {
    // A shootout kick has no minute: it belongs to the shootout, which the progress list covers.
    if (e.kind === "shootout" || e.kind === "action") continue;
    // The feed writes minutes bare; a summary row is read as a column, so it carries the tick.
    const when = `${matchMinute(match.rules, e.period, e.atMs ?? 0)}'`;

    if (e.kind === "goal") {
      // An own goal counts for the other side, which is the side the event is recorded against.
      score[e.side] += 1;
      const scorer = nameOf(match, e.how === "own_goal" ? otherOf(e.side) : e.side, e.scorerId);
      const assist = nameOf(match, e.side, e.assistId);
      const how = e.how === "penalty" ? " (penalty)" : e.how === "own_goal" ? " (own goal)" : "";
      out.push({
        id: e.id,
        when,
        text: `${scorer ?? match.sides[e.side].name}${how}${assist ? ` — assist ${assist}` : ""}`,
        side: e.side,
        mark: "⚽",
        score: `${score.A}–${score.B}`,
        big: true,
      });
      continue;
    }

    if (e.kind === "card") {
      const player = nameOf(match, e.side, e.playerId) ?? match.sides[e.side].name;
      const count = e.colour === "yellow" ? (yellows.get(e.playerId ?? "") ?? 0) + 1 : 0;
      if (e.colour === "yellow") yellows.set(e.playerId ?? "", count);
      const second = e.colour === "yellow" && count >= 2;
      out.push({
        id: e.id,
        when,
        text: second ? `${player} — second yellow, off` : player,
        side: e.side,
        mark: e.colour === "red" || second ? "🟥" : "🟨",
        score: `${score.A}–${score.B}`,
        big: e.colour === "red" || second,
      });
      continue;
    }

    if (e.kind === "substitution") {
      const on = nameOf(match, e.side, e.onId);
      const off = nameOf(match, e.side, e.offId);
      out.push({
        id: e.id,
        when,
        text: `${on ?? "Substitute"} on for ${off ?? "a player"}`,
        side: e.side,
        mark: "⇄",
        score: `${score.A}–${score.B}`,
        big: false,
      });
    }
  }

  return out;
}

const otherOf = (s: FootballSide): FootballSide => (s === "A" ? "B" : "A");

/** The score at the end of each period that has finished: half time, full time, extra time. */
export function footballPeriodScores(match: FootballMatch): { label: string; score: string }[] {
  const out: { label: string; score: string }[] = [];
  const score: Record<FootballSide, number> = { A: 0, B: 0 };
  const events = activeEvents(match.events);
  const last = match.period;

  for (let period = 1; period <= Math.min(last, periodsInMatch(match.rules)); period++) {
    if (periodKind(match.rules, period) === "shootout") continue;
    for (const e of events) {
      if (e.kind === "goal" && e.period === period) score[e.side] += 1;
    }
    // A period only gets a line once it is over; the one in progress is already on the scoreboard.
    if (period < last || match.status === "closed") {
      out.push({ label: `End of ${periodLabel(match.rules, period).toLowerCase()}`, score: `${score.A}–${score.B}` });
    }
  }

  const state = footballState(match);
  if (state.sides.A.shootoutTaken + state.sides.B.shootoutTaken > 0) {
    out.push({ label: "Penalty shootout", score: `${state.sides.A.shootoutScore}–${state.sides.B.shootoutScore}` });
  }
  return out;
}

/** The handful of players a report would name, with what they did. */
export function footballAwards(match: FootballMatch, state: FootballState): { label: string; value: string }[] {
  const players = matchPlayerStats(match);
  const out: { label: string; value: string }[] = [];
  const best = <T,>(list: T[], score: (t: T) => number) => {
    const top = [...list].sort((a, b) => score(b) - score(a))[0];
    return top && score(top) > 0 ? top : undefined;
  };

  const scorer = best(players, (p) => p.goals);
  if (scorer) {
    out.push({
      label: scorer.goals >= 3 ? "Hat-trick" : "Top scorer",
      value: `${scorer.name} — ${scorer.goals} ${scorer.goals === 1 ? "goal" : "goals"}`,
    });
  }

  const creator = best(players, (p) => p.assists);
  if (creator) out.push({ label: "Most assists", value: `${creator.name} — ${creator.assists}` });

  const keeper = best(players, (p) => p.saves);
  if (keeper) out.push({ label: "Most saves", value: `${keeper.name} — ${keeper.saves}` });

  const runner = best(players, (p) => p.dribbles);
  if (runner) out.push({ label: "Most dribbles", value: `${runner.name} — ${runner.dribbles}` });

  const clean = players.filter((p) => p.cleanSheet);
  if (clean.length > 0) out.push({ label: "Clean sheet", value: clean.map((p) => p.name).join(", ") });

  const off = players.filter((p) => p.sentOff);
  if (off.length > 0) out.push({ label: "Sent off", value: off.map((p) => p.name).join(", ") });

  if (match.status === "closed") {
    const result = footballResult(match, state);
    if (result.onPenalties) out.push({ label: "Decided by", value: "Penalty shootout" });
  }
  return out;
}
