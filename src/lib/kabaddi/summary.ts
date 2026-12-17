/**
 * The kabaddi match as a league match report reads it: raid by raid, and the numbers quoted after.
 *
 * Pro Kabaddi's own vocabulary throughout — successful raids, super tackles, all-outs inflicted,
 * Super 10s and High 5s — because a kabaddi follower looking for their numbers is looking for
 * those words, not for a generic "points scored".
 */
import { kabaddiState, type KabaddiState, type RaidResult } from "./engine";
import { matchPlayerStats } from "./stats";
import type { KabaddiMatch, KabaddiSide } from "./types";

export interface RaidRow {
  id: string;
  /** "H1 · R7": the half and this side's raid number within the match. */
  when: string;
  side: KabaddiSide;
  raider: string;
  /** "2 touch + bonus", "empty", "raider out". */
  outcome: string;
  points: string;
  score: string;
  /** Super raid, super tackle, all-out, do-or-die: the raids a report would pick out. */
  tags: string[];
  big: boolean;
}

const playerName = (match: KabaddiMatch, side: KabaddiSide, id?: string) =>
  match.sides[side].players.find((p) => p.id === id)?.name;

const other = (s: KabaddiSide): KabaddiSide => (s === "A" ? "B" : "A");

/** Every raid, oldest first, with what it produced. */
export function kabaddiRaidRows(match: KabaddiMatch, state: KabaddiState): RaidRow[] {
  const counts: Record<KabaddiSide, number> = { A: 0, B: 0 };

  return state.raids.map((r: RaidResult) => {
    counts[r.raid.side] += 1;
    const tacklers = (r.raid.tacklerIds ?? [])
      .map((id) => playerName(match, other(r.raid.side), id))
      .filter(Boolean);

    const pieces: string[] = [];
    if (r.raid.touches > 0) pieces.push(`${r.raid.touches} touch${r.raid.touches > 1 ? "es" : ""}`);
    if (r.raid.bonus) pieces.push("bonus");
    if (r.raid.raiderOut) pieces.push(tacklers.length > 0 ? `tackled by ${tacklers[0]}` : "raider out");
    if (pieces.length === 0) pieces.push("empty raid");

    const tags: string[] = [];
    if (r.superRaid) tags.push("Super raid");
    if (r.superTackle) tags.push("Super tackle");
    if (r.doOrDie) tags.push("Do-or-die");
    // `allOut` names the side that scored the all-out, not the side that was emptied.
    if (r.allOut) tags.push(`All out inflicted by ${match.sides[r.allOut].name}`);

    const gained = r.points[r.raid.side];
    const conceded = r.points[other(r.raid.side)];

    return {
      id: r.raid.id,
      when: `H${r.raid.half} · R${counts[r.raid.side]}`,
      side: r.raid.side,
      raider: playerName(match, r.raid.side, r.raid.raiderId) ?? match.sides[r.raid.side].name,
      outcome: pieces.join(" + "),
      points: gained > 0 ? `+${gained}` : conceded > 0 ? `−${conceded}` : "0",
      score: `${r.scoreAfter.A}–${r.scoreAfter.B}`,
      tags,
      big: !!r.allOut || r.superRaid || r.superTackle,
    };
  });
}

/** Only the raids that changed the shape of the match, for the Summary tab. */
export function kabaddiKeyRaids(match: KabaddiMatch, state: KabaddiState): RaidRow[] {
  return kabaddiRaidRows(match, state).filter((r) => r.big);
}

/** The score at the end of each half that has finished. */
export function kabaddiHalfScores(match: KabaddiMatch, state: KabaddiState): { label: string; score: string }[] {
  const out: { label: string; score: string }[] = [];
  for (let half = 1; half <= match.rules.halves; half++) {
    const last = state.raids.filter((r) => r.raid.half === half).at(-1);
    if (!last) continue;
    const over = half < match.half || match.status === "closed";
    if (!over) continue;
    out.push({ label: `End of half ${half}`, score: `${last.scoreAfter.A}–${last.scoreAfter.B}` });
  }
  return out;
}

/** Paired team numbers for the split bars. */
export function kabaddiTeamStats(match: KabaddiMatch, state: KabaddiState) {
  const side = (s: KabaddiSide) => {
    const raids = state.raids.filter((r) => r.raid.side === s);
    const players = matchPlayerStats(match).filter((p) => p.side === s);
    return {
      raids: raids.length,
      successful: raids.filter((r) => r.points[s] > 0).length,
      empty: raids.filter((r) => r.points.A === 0 && r.points.B === 0).length,
      touchPoints: players.reduce((n, p) => n + p.touchPoints, 0),
      bonusPoints: players.reduce((n, p) => n + p.bonusPoints, 0),
      tacklePoints: players.reduce((n, p) => n + p.tacklePoints, 0),
      superRaids: raids.filter((r) => r.superRaid).length,
      superTackles: state.raids.filter((r) => r.raid.side === other(s) && r.superTackle).length,
      allOutsInflicted: state.allOuts[s],
    };
  };
  return { A: side("A"), B: side("B") };
}

/** The players a report would name. */
export function kabaddiAwards(match: KabaddiMatch): { label: string; value: string }[] {
  const players = matchPlayerStats(match);
  const out: { label: string; value: string }[] = [];
  const best = (score: (p: (typeof players)[number]) => number) => {
    const top = [...players].sort((a, b) => score(b) - score(a))[0];
    return top && score(top) > 0 ? top : undefined;
  };

  const raider = best((p) => p.raidPoints);
  if (raider) out.push({ label: "Best raider", value: `${raider.name} — ${raider.raidPoints} raid points` });

  const defender = best((p) => p.tacklePoints);
  if (defender) out.push({ label: "Best defender", value: `${defender.name} — ${defender.tacklePoints} tackle points` });

  const tens = players.filter((p) => p.superTen);
  if (tens.length > 0) out.push({ label: "Super 10", value: tens.map((p) => p.name).join(", ") });

  const fives = players.filter((p) => p.highFive);
  if (fives.length > 0) out.push({ label: "High 5", value: fives.map((p) => p.name).join(", ") });

  const doubles = players.filter((p) => p.double);
  if (doubles.length > 0) out.push({ label: "Super 10 and High 5", value: doubles.map((p) => p.name).join(", ") });

  const state = kabaddiState(match);
  const allOuts = state.allOuts.A + state.allOuts.B;
  if (allOuts > 0) {
    out.push({
      label: "All-outs inflicted",
      value: `${match.sides.A.name} ${state.allOuts.A} · ${match.sides.B.name} ${state.allOuts.B}`,
    });
  }
  return out;
}

/** The one-line result, in the words a kabaddi report uses. */
export function kabaddiResultText(match: KabaddiMatch, state: KabaddiState): string {
  const score = `${state.score.A}–${state.score.B}`;
  if (match.outcome?.type === "no_result") return "No result.";
  if (match.outcome?.type === "forfeit" && match.outcome.winner) {
    return `${match.sides[match.outcome.winner].name} win by forfeit.`;
  }
  if (!state.winner) return `Match tied ${score}.`;
  const margin = Math.abs(state.score.A - state.score.B);
  return `${match.sides[state.winner].name} win ${score} — by ${margin} point${margin === 1 ? "" : "s"}.`;
}
