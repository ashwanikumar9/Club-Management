/**
 * The football match reduced to what changed it, and the numbers a match report quotes.
 *
 * Derived from the same event log as everything else: nothing here is stored. The split between
 * this and the commentary is the split every match page makes — commentary is every line, summary
 * is the goals, the cards, the substitutions and the staging posts.
 */
import { currentRun, plural, type Insight } from "../insights";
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
  mark: "goal" | "yellow" | "red" | "sub";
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
      const team = match.sides[e.side].name;
      // Written as a sentence rather than a slash-separated record, and always saying which team
      // the goal counts for — which matters most for an own goal, where the scorer is on the other.
      const text =
        e.how === "own_goal"
          ? `${scorer ?? "An own goal"} turns it into their own net. The goal counts for ${team}.`
          : e.how === "penalty"
            ? `${scorer ?? team} scores from the penalty spot for ${team}.`
            : scorer
              ? `${scorer} scores for ${team}${assist ? `, set up by ${assist}` : ""}.`
              : `${team} score.`;
      out.push({
        id: e.id,
        when,
        text,
        side: e.side,
        mark: "goal",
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
      const teamName = match.sides[e.side].name;
      out.push({
        id: e.id,
        when,
        text: second
          ? `${player} picks up a second yellow and is off. ${teamName} are down to ten.`
          : e.colour === "red"
            ? `${player} is sent off. ${teamName} are down to ten.`
            : `${player} is booked.`,
        side: e.side,
        mark: e.colour === "red" || second ? "red" : "yellow",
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
        text: `${match.sides[e.side].name} change: ${on ?? "a substitute"} on, ${off ?? "a player"} off.`,
        side: e.side,
        mark: "sub",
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
      value: `${scorer.name} — ${plural(scorer.goals, "goal")}`,
    });
  }

  const creator = best(players, (p) => p.assists);
  if (creator) out.push({ label: "Most assists", value: `${creator.name} — ${plural(creator.assists, "assist")}` });

  const keeper = best(players, (p) => p.saves);
  if (keeper) out.push({ label: "Most saves", value: `${keeper.name} — ${plural(keeper.saves, "save")}` });

  const runner = best(players, (p) => p.dribbles);
  if (runner) out.push({ label: "Most dribbles", value: `${runner.name} — ${plural(runner.dribbles, "dribble")}` });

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

/**
 * What a commentator would point out, written so it reads the same whichever side you support.
 *
 * Counts only. "Jharkhand have had six of the last eight shots" is something a Bihar supporter
 * would accept; "Jharkhand are on top" is not.
 */
export function footballInsights(match: FootballMatch, state: FootballState): Insight[] {
  const out: Insight[] = [];
  const name = (s: FootballSide) => match.sides[s].name;
  const events = activeEvents(match.events);
  const goals = events.filter((e) => e.kind === "goal");

  const run = currentRun(goals, (g) => g.side);
  if (run && run.length >= 2) {
    out.push({ id: "run", text: `${name(run.side as FootballSide)} have scored the last ${plural(run.length, "goal")}.` });
  }

  const players = matchPlayerStats(match);
  const shots = { A: 0, B: 0 };
  for (const p of players) shots[p.side] += p.shots;
  if (shots.A + shots.B >= 4) {
    const ahead = shots.A > shots.B ? "A" : shots.B > shots.A ? "B" : null;
    if (ahead) {
      out.push({
        id: "shots",
        text: `${match.status === "closed" ? "Shots" : "Shots so far"}: ${name("A")} ${shots.A}, ${name("B")} ${shots.B}.`,
      });
    }
  }

  for (const side of ["A", "B"] as FootballSide[]) {
    const off = state.sides[side].sentOff.length;
    if (off > 0) {
      out.push({
        id: `off-${side}`,
        text: `${name(side)} are down to ${11 - off >= 0 ? match.rules.playersPerSide - off : 0} players after ${plural(off, "sending-off")}.`,
      });
    }
  }

  if (state.leader === null && match.status === "live" && goals.length > 0) {
    out.push({ id: "level", text: `Level at ${state.score.A}–${state.score.B}.` });
  }

  const keeper = players.filter((p) => p.saves >= 3).sort((a, b) => b.saves - a.saves)[0];
  if (keeper) out.push({ id: "saves", text: `${keeper.name} has made ${plural(keeper.saves, "save")}.` });

  return out.slice(0, 4);
}
