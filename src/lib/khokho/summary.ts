/**
 * The kho-kho match turn by turn, in Ultimate Kho Kho's own vocabulary.
 *
 * A kho-kho match is read as four turns, each one a defending side trying to survive batches of
 * three on the mat while the chasers take them out. So the unit here is the turn, and inside it
 * the batch — which is exactly how a UKK report is written ("their first batch lasted 5:17 and
 * took three dream run points").
 */
import { plural, type Insight } from "../insights";
import { formatElapsed } from "./clock";
import { khoKhoState, type KhoKhoState, type TurnState } from "./engine";
import { matchPlayerStats } from "./stats";
import type { KhoKhoMatch, KhoKhoSide } from "./types";

export interface TurnLine {
  id: string;
  when: string;
  side: KhoKhoSide;
  text: string;
  score: string;
  mark: "star" | "dot" | "clock";
  big: boolean;
}

const nameOf = (match: KhoKhoMatch, side: KhoKhoSide, id?: string) =>
  match.sides[side].players.find((p) => p.id === id)?.name;

const OUT_WORD: Record<string, string> = {
  pole_dive: "pole dive",
  sky_dive: "sky dive",
  touch: "touch",
};

/** Outs nobody chased down: the runner left the field or gave themselves up. */
const UNCHASED: Record<string, string> = {
  boundary: "steps out of bounds",
  self_out: "gives themselves up",
};

/** Everything that happened inside one turn, oldest first. */
export function khoKhoTurnLines(match: KhoKhoMatch, turn: TurnState): TurnLine[] {
  const lines: TurnLine[] = [];

  for (const o of turn.outs) {
    const chaser = nameOf(match, turn.chasing, o.out.chaserId);
    const runner = nameOf(match, turn.defending, o.out.runnerId);
    const how = OUT_WORD[o.out.how];
    const chasing = match.sides[turn.chasing].name;
    // Named with the team that earned the points, not signed against whoever is defending.
    const award = o.points > 0 ? ` — ${o.points} ${o.points === 1 ? "point" : "points"} to ${chasing}` : "";
    const text = UNCHASED[o.out.how]
      ? `${runner ?? "A runner"} ${UNCHASED[o.out.how]}${award}.`
      : chaser
        ? `${chaser} puts ${runner ?? "a runner"} out with a ${how ?? "touch"}${award}.`
        : `${runner ?? "A runner"} is out${how ? `, ${how}` : ""}${award}.`;
    lines.push({
      id: o.out.id,
      when: `B${o.batch}`,
      side: turn.chasing,
      text,
      score: `${o.scoreAfter.A}–${o.scoreAfter.B}`,
      mark: o.allOut || o.out.how === "sky_dive" ? "star" : "dot",
      big: o.allOut,
    });
  }

  for (const d of turn.dreamRuns) {
    lines.push({
      id: d.event.id,
      when: `B${d.batch}`,
      side: turn.defending,
      text: `${match.sides[turn.defending].name} survive long enough for a dream run — ${d.points} ${
        d.points === 1 ? "point" : "points"
      } to them.`,
      score: `${d.scoreAfter.A}–${d.scoreAfter.B}`,
      mark: "clock",
      big: d.points >= 3,
    });
  }

  // Both lists are already in order within themselves; interleaving by score keeps the turn
  // readable without needing the original event order, which batches do not preserve.
  return lines.sort((a, b) => a.when.localeCompare(b.when));
}

export interface TurnSummary {
  turn: number;
  innings: number;
  chasing: string;
  defending: string;
  chasePoints: number;
  dreamRunPoints: number;
  allOuts: number;
  batches: number;
  lines: TurnLine[];
  scoreAfter: string;
}

/** Each turn, with who chased, what they took, and what the defenders held out for. */
export function khoKhoTurnSummaries(match: KhoKhoMatch, state: KhoKhoState): TurnSummary[] {
  return state.turns.map((t) => {
    const last = [...t.outs.map((o) => o.scoreAfter), ...t.dreamRuns.map((d) => d.scoreAfter)].at(-1);
    return {
      turn: t.turn,
      innings: t.innings,
      chasing: match.sides[t.chasing].name,
      defending: match.sides[t.defending].name,
      chasePoints: t.chasePoints,
      dreamRunPoints: t.dreamRunPoints,
      allOuts: t.allOuts,
      batches: t.batch,
      lines: khoKhoTurnLines(match, t),
      scoreAfter: last ? `${last.A}–${last.B}` : "0–0",
    };
  });
}

/** The score at the end of each completed turn, for the Summary tab's progress list. */
export function khoKhoTurnScores(match: KhoKhoMatch, state: KhoKhoState): { label: string; score: string }[] {
  return khoKhoTurnSummaries(match, state)
    .filter((t) => t.turn < match.turn || match.status === "closed")
    .map((t) => ({ label: `End of turn ${t.turn}`, score: t.scoreAfter }));
}

/** Paired team numbers for the split bars. */
export function khoKhoTeamStats(match: KhoKhoMatch, state: KhoKhoState) {
  const side = (s: KhoKhoSide) => {
    const chasing = state.turns.filter((t) => t.chasing === s);
    const defending = state.turns.filter((t) => t.defending === s);
    const outs = chasing.flatMap((t) => t.outs);
    return {
      chasePoints: chasing.reduce((n, t) => n + t.chasePoints, 0),
      outs: outs.length,
      poleDives: outs.filter((o) => o.out.how === "pole_dive").length,
      skyDives: outs.filter((o) => o.out.how === "sky_dive").length,
      allOuts: chasing.reduce((n, t) => n + t.allOuts, 0),
      dreamRunPoints: defending.reduce((n, t) => n + t.dreamRunPoints, 0),
      dreamRuns: defending.reduce((n, t) => n + t.dreamRuns.length, 0),
    };
  };
  return { A: side("A"), B: side("B") };
}

/** The awards a UKK report hands out. */
export function khoKhoAwards(match: KhoKhoMatch): { label: string; value: string }[] {
  const players = matchPlayerStats(match).players;
  const out: { label: string; value: string }[] = [];
  const best = (score: (p: (typeof players)[number]) => number) => {
    const top = [...players].sort((a, b) => score(b) - score(a))[0];
    return top && score(top) > 0 ? top : undefined;
  };

  const attacker = best((p) => p.chasePoints);
  if (attacker) out.push({ label: "Best attacker", value: `${attacker.name} — ${plural(attacker.chasePoints, "point")}` });

  const defender = best((p) => p.dreamRunPoints);
  if (defender) out.push({ label: "Best defender", value: `${defender.name} — ${plural(defender.dreamRunPoints, "dream run point")}` });

  const diver = best((p) => p.skyDives + p.poleDives);
  if (diver) {
    out.push({
      label: "Most dives",
      value: `${diver.name} — ${diver.skyDives + diver.poleDives} (${diver.skyDives} sky, ${diver.poleDives} pole)`,
    });
  }

  const state = khoKhoState(match);
  const longest = state.turns
    .flatMap((t) => t.dreamRuns.map((d) => ({ points: d.points, side: t.defending })))
    .sort((a, b) => b.points - a.points)[0];
  if (longest) {
    out.push({ label: "Biggest dream run", value: `${match.sides[longest.side].name} — ${plural(longest.points, "point")}` });
  }
  return out;
}

/** The one-line result. */
export function khoKhoResultText(match: KhoKhoMatch, state: KhoKhoState): string {
  const score = `${state.score.A}–${state.score.B}`;
  if (match.outcome?.type === "no_result") return "No result.";
  if (match.outcome?.type === "forfeit" && match.outcome.winner) {
    return `${match.sides[match.outcome.winner].name} win by walkover.`;
  }
  if (!state.winner) return `Match tied ${score}.`;
  return `${match.sides[state.winner].name} win ${score} — by ${state.margin} point${state.margin === 1 ? "" : "s"}.`;
}

/** How long the current batch has survived, for the live header. */
export { formatElapsed };

/** What a commentator would point out, in counts rather than characterisations. */
export function khoKhoInsights(match: KhoKhoMatch, state: KhoKhoState): Insight[] {
  const out: Insight[] = [];
  const name = (s: KhoKhoSide) => match.sides[s].name;
  const turn = state.current;

  if (turn) {
    if (turn.dreamRunPoints > 0) {
      out.push({
        id: "dream",
        text: `${name(turn.defending)} have ${plural(turn.dreamRunPoints, "dream run point")} in this turn.`,
      });
    }
    if (turn.chasePoints > 0) {
      out.push({
        id: "chase",
        text: `${name(turn.chasing)} have taken ${plural(turn.chasePoints, "point")} chasing in turn ${turn.turn}.`,
      });
    }
    if (turn.allOuts > 0) {
      out.push({ id: "allout", text: `${plural(turn.allOuts, "all out")} already in this turn.` });
    }
  }

  const completed = state.turns.filter((t) => t.turn < match.turn || match.status === "closed");
  if (completed.length >= 2) {
    const best = [...completed].sort((a, b) => b.chasePoints - a.chasePoints)[0];
    out.push({
      id: "best-turn",
      text: `${match.status === "closed" ? "Best turn" : "Best turn so far"}: ${name(best.chasing)} with ${plural(best.chasePoints, "point")} in turn ${best.turn}.`,
    });
  }

  if (state.leader === null && state.turns.length > 0) {
    out.push({ id: "level", text: `Level at ${state.score.A}–${state.score.B}.` });
  } else if (state.leader && state.margin > 0) {
    out.push({ id: "lead", text: `${name(state.leader)} lead by ${plural(state.margin, "point")}.` });
  }

  return out.slice(0, 4);
}
