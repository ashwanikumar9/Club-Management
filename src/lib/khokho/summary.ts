/**
 * The kho-kho match turn by turn, in Ultimate Kho Kho's own vocabulary.
 *
 * A kho-kho match is read as four turns, each one a defending side trying to survive batches of
 * three on the mat while the chasers take them out. So the unit here is the turn, and inside it
 * the batch — which is exactly how a UKK report is written ("their first batch lasted 5:17 and
 * took three dream run points").
 */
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
  mark: string;
  big: boolean;
}

const nameOf = (match: KhoKhoMatch, side: KhoKhoSide, id?: string) =>
  match.sides[side].players.find((p) => p.id === id)?.name;

const OUT_WORD: Record<string, string> = {
  pole_dive: "pole dive",
  sky_dive: "sky dive",
  touch: "touch",
  boundary: "out of bounds",
  self_out: "self out",
};

/** Everything that happened inside one turn, oldest first. */
export function khoKhoTurnLines(match: KhoKhoMatch, turn: TurnState): TurnLine[] {
  const lines: TurnLine[] = [];

  for (const o of turn.outs) {
    const chaser = nameOf(match, turn.chasing, o.out.chaserId);
    const runner = nameOf(match, turn.defending, o.out.runnerId);
    const how = OUT_WORD[o.out.how] ?? "out";
    lines.push({
      id: o.out.id,
      when: `B${o.batch}`,
      side: turn.chasing,
      text: `${runner ?? "Runner"} out — ${how}${chaser ? `, ${chaser}` : ""}`,
      score: `${o.scoreAfter.A}–${o.scoreAfter.B}`,
      mark: o.allOut ? "★" : o.out.how === "sky_dive" ? "✦" : "•",
      big: o.allOut,
    });
  }

  for (const d of turn.dreamRuns) {
    lines.push({
      id: d.event.id,
      when: `B${d.batch}`,
      side: turn.defending,
      text: `Dream run — ${d.points} point${d.points === 1 ? "" : "s"} to ${match.sides[turn.defending].name}`,
      score: `${d.scoreAfter.A}–${d.scoreAfter.B}`,
      mark: "⏱",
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
  if (attacker) out.push({ label: "Best attacker", value: `${attacker.name} — ${attacker.chasePoints} points` });

  const defender = best((p) => p.dreamRunPoints);
  if (defender) out.push({ label: "Best defender", value: `${defender.name} — ${defender.dreamRunPoints} dream run points` });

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
    out.push({ label: "Biggest dream run", value: `${match.sides[longest.side].name} — ${longest.points} points` });
  }
  return out;
}

/** The one-line result. */
export function khoKhoResultText(match: KhoKhoMatch, state: KhoKhoState): string {
  const score = `${state.score.A}–${state.score.B}`;
  if (!state.winner) return `Match tied ${score}.`;
  return `${match.sides[state.winner].name} win ${score} — by ${state.margin} point${state.margin === 1 ? "" : "s"}.`;
}

/** How long the current batch has survived, for the live header. */
export { formatElapsed };
