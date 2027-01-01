/**
 * The kabaddi match as a league match report reads it: raid by raid, and the numbers quoted after.
 *
 * Pro Kabaddi's own vocabulary throughout — successful raids, super tackles, all-outs inflicted,
 * Super 10s and High 5s — because a kabaddi follower looking for their numbers is looking for
 * those words, not for a generic "points scored".
 */
import { currentRun, leadChanges, plural, type Insight } from "../insights";
import { kabaddiState, type KabaddiState, type RaidResult } from "./engine";
import { matchPlayerStats } from "./stats";
import type { KabaddiMatch, KabaddiSide } from "./types";

export interface RaidAward {
  side: KabaddiSide;
  team: string;
  points: number;
  /** What the points were for, in the sport's own words: "raid points", "tackle point". */
  kind: string;
  /** Who earned them, when the scorer named someone. */
  by?: string;
}

export interface RaidRow {
  id: string;
  /** "H1 · R7": the half and this side's raid number within the match. */
  when: string;
  /** The side that raided. Used only to say whose raid it was, never to sign the points. */
  side: KabaddiSide;
  raider: string;
  /**
   * The raid in a sentence, written the same way whichever side the reader supports.
   *
   * No signed numbers: "+2" and "−1" are only meaningful if you have already decided whose side
   * you are on, and a viewer opening a match between two teams they do not know has not. Every
   * point is named with the team that earned it instead.
   */
  summary: string;
  /** Who scored what. Empty for an empty raid, and two entries when both sides took a point. */
  awards: RaidAward[];
  score: string;
  /** Super raid, super tackle, all-out, do-or-die: the raids a report would pick out. */
  tags: string[];
  big: boolean;
}


const playerName = (match: KabaddiMatch, side: KabaddiSide, id?: string) =>
  match.sides[side].players.find((p) => p.id === id)?.name;

const other = (s: KabaddiSide): KabaddiSide => (s === "A" ? "B" : "A");

/** Every raid, oldest first, with what it produced and who it went to. */
export function kabaddiRaidRows(match: KabaddiMatch, state: KabaddiState): RaidRow[] {
  const counts: Record<KabaddiSide, number> = { A: 0, B: 0 };

  return state.raids.map((r: RaidResult) => {
    counts[r.raid.side] += 1;
    const raidingSide = r.raid.side;
    const defendingSide = other(raidingSide);
    const raiding = match.sides[raidingSide].name;
    const defending = match.sides[defendingSide].name;
    const raider = playerName(match, raidingSide, r.raid.raiderId);
    const tacklers = (r.raid.tacklerIds ?? [])
      .map((id) => playerName(match, defendingSide, id))
      .filter((n): n is string => !!n);
    const tackler = tacklers[0];
    const who = raider ?? `the ${raiding} raider`;

    const awards: RaidAward[] = [];
    const gained = r.points[raidingSide];
    const conceded = r.points[defendingSide];

    if (gained > 0) {
      // Touch and bonus are different points and a kabaddi follower counts them separately, so the
      // chip says which it was rather than lumping both under "raid points".
      const kind =
        r.raid.touches > 0 && r.raid.bonus
          ? "touch + bonus"
          : r.raid.bonus && r.raid.touches === 0
            ? "bonus point"
            : r.allOut === raidingSide && r.raid.touches === 0
              ? "all-out points"
              : gained === 1
                ? "raid point"
                : "raid points";
      awards.push({ side: raidingSide, team: raiding, points: gained, kind, by: raider ?? undefined });
    }
    if (conceded > 0) {
      const kind =
        r.allOut === defendingSide && !r.raid.raiderOut
          ? "all-out points"
          : r.superTackle
            ? "super tackle"
            : conceded === 1
              ? "tackle point"
              : "tackle points";
      awards.push({ side: defendingSide, team: defending, points: conceded, kind, by: tackler });
    }

    const tags: string[] = [];
    if (r.superRaid) tags.push("Super raid");
    if (r.superTackle) tags.push("Super tackle");
    if (r.doOrDie) tags.push("Do-or-die");
    if (r.allOut) tags.push(`All out inflicted by ${match.sides[r.allOut].name}`);

    return {
      id: r.raid.id,
      when: `H${r.raid.half} · R${counts[raidingSide]}`,
      side: raidingSide,
      raider: raider ?? raiding,
      summary: raidSentence({ who, raiding, defending, tackler, result: r }),
      awards,
      score: `${r.scoreAfter.A}–${r.scoreAfter.B}`,
      tags,
      big: !!r.allOut || r.superRaid || r.superTackle,
    };
  });
}

/**
 * One raid in a sentence, written for someone who supports neither side.
 *
 * It says what happened and who did it. What it is worth, and to whom, is carried by the awards
 * beside it — so the sentence never has to pick a point of view to be read from.
 */
function raidSentence(args: {
  who: string;
  raiding: string;
  defending: string;
  tackler?: string;
  result: RaidResult;
}): string {
  const { who, defending, tackler, result } = args;
  const { raid } = result;
  const touches = raid.touches === 1 ? "one touch" : `${raid.touches} touches`;

  if (raid.touches > 0 && raid.raiderOut) {
    const caught = tackler ? `${tackler} makes the catch on the way back` : `${defending} make the catch on the way back`;
    return `${who} gets ${touches}, and ${caught}.`;
  }
  if (raid.raiderOut) {
    const how = result.superTackle
      ? `with only ${result.defendersAtStart} defenders on the mat`
      : result.doOrDie
        ? "on a do-or-die raid"
        : "";
    if (raid.declaredOut) return `${who} comes back empty from a do-or-die raid and is out.`;
    // The raider is named here rather than left as "him": each row is read on its own, and a row
    // that starts "Mohit brings him down" gives the reader no idea who was raiding.
    const by = tackler ? `${tackler} brings ${who} down` : `${defending} bring ${who} down`;
    return `${by}${how ? ` ${how}` : ""}.`;
  }
  if (raid.touches > 0 && raid.bonus) return `${who} takes the bonus and ${touches}, and gets home.`;
  if (raid.touches > 0) return `${who} gets ${touches} and gets home.`;
  if (raid.bonus) return `${who} goes for the bonus line and takes it.`;
  return `${who} comes back empty.`;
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
  if (raider) out.push({ label: "Best raider", value: `${raider.name} — ${plural(raider.raidPoints, "raid point")}` });

  const defender = best((p) => p.tacklePoints);
  if (defender) out.push({ label: "Best defender", value: `${defender.name} — ${plural(defender.tacklePoints, "tackle point")}` });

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
    return `${match.sides[match.outcome.winner].name} win by walkover.`;
  }
  if (!state.winner) return `Match tied ${score}.`;
  const margin = Math.abs(state.score.A - state.score.B);
  return `${match.sides[state.winner].name} win ${score} — by ${margin} point${margin === 1 ? "" : "s"}.`;
}

/**
 * What a commentator would point out, written so it reads the same whichever side you support.
 *
 * Only counts, never characterisations: "Patna have won five of the last six raids" is a fact a
 * Bengal supporter would accept; "Patna are dominant" is not.
 */
export function kabaddiInsights(match: KabaddiMatch, state: KabaddiState): Insight[] {
  const out: Insight[] = [];
  const name = (s: KabaddiSide) => match.sides[s].name;
  const raids = state.raids;
  if (raids.length < 3) return out;

  // Who has taken the points lately. A raid where both sides scored belongs to neither run.
  const run = currentRun(raids, (r) => {
    const a = r.points.A;
    const b = r.points.B;
    if (a > 0 && b === 0) return "A";
    if (b > 0 && a === 0) return "B";
    return null;
  });
  if (run && run.length >= 3) {
    out.push({
      id: "run",
      text: `${name(run.side as KabaddiSide)} have taken the points in ${plural(run.length, "raid")} in a row.`,
    });
  }

  const changes = leadChanges(raids.map((r) => r.scoreAfter));
  if (changes >= 2) {
    out.push({ id: "lead", text: `The lead has changed hands ${plural(changes, "time")}.` });
  } else if (state.score.A === state.score.B && raids.length >= 6) {
    out.push({ id: "level", text: `Level at ${state.score.A}–${state.score.B} after ${plural(raids.length, "raid")}.` });
  }

  // A side one or two players from an all out is the thing everyone in the hall is watching.
  for (const side of ["A", "B"] as KabaddiSide[]) {
    const left = state.onMat[side];
    if (match.status === "live" && left > 0 && left <= 2) {
      out.push({
        id: `mat-${side}`,
        text: `${name(side)} are down to ${plural(left, "player")} on the mat; another out is an all out.`,
      });
    }
  }

  const recent = raids.slice(-5);
  for (const side of ["A", "B"] as KabaddiSide[]) {
    const theirs = recent.filter((r) => r.raid.side === side);
    if (theirs.length >= 3 && theirs.every((r) => r.points[side] === 0)) {
      out.push({ id: `dry-${side}`, text: `${name(side)} have not scored from their last ${theirs.length} raids.` });
    }
  }

  const doOrDie = raids.filter((r) => r.doOrDie);
  if (doOrDie.length >= 2) {
    const converted = doOrDie.filter((r) => r.points[r.raid.side] > 0).length;
    out.push({
      id: "dod",
      text: `${plural(doOrDie.length, "do-or-die raid")}${match.status === "closed" ? "" : " so far"}, ${converted} of them scored.`,
    });
  }

  return out.slice(0, 4);
}
