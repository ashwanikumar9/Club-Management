/**
 * Hundreds of games nobody planned.
 *
 * Every other test plays a situation somebody thought of. These play whatever a seeded dice roll says,
 * through the same functions the scoring screen calls, and keep a second set of books beside the app
 * in the plainest arithmetic possible. Where the two disagree, one of them is wrong.
 *
 * The seed is in the test name, so a failure can be played again.
 */
import { describe, expect, it } from "vitest";
import { availableBowlers, cricketState } from "@/lib/cricket/engine";
import {
  FREE_HIT_WICKETS,
  createCricketMatch,
  nextCricketUndo,
  recordBall,
  setBatters,
  setBowler,
  setToss,
  startCricketMatch,
  startNextInnings,
  stepBackCricket,
  type NewBall,
} from "@/lib/cricket/mutations";
import { CRICKET_RULES } from "@/lib/cricket/rules";
import type { CricketMatch, Dismissal } from "@/lib/cricket/types";
import { footballState } from "@/lib/football/engine";
import {
  createFootballMatch,
  recordCard,
  recordGoal,
  recordSubstitution,
  setKickOff,
  startFootballMatch,
  undoLastFootball,
} from "@/lib/football/mutations";
import { FOOTBALL_RULES } from "@/lib/football/rules";
import { kabaddiState } from "@/lib/kabaddi/engine";
import { createKabaddiMatch, recordRaid, setFirstRaider, startKabaddiMatch, undoLastKabaddi } from "@/lib/kabaddi/mutations";
import { KABADDI_RULES } from "@/lib/kabaddi/rules";

const S = "9000000001";
const GAMES = 120;
const seeds = Array.from({ length: GAMES }, (_, i) => i + 1);

/** A small repeatable dice. */
function dice(seed: number) {
  let a = seed * 0x9e3779b9;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    upTo: (n: number) => Math.floor(next() * n),
    chance: (p: number) => next() < p,
    one: <T,>(from: readonly T[]): T => from[Math.floor(next() * from.length)],
  };
}
type Dice = ReturnType<typeof dice>;

const squad = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => ({ name: `${prefix}${i + 1}`, jersey: String(i + 1) }));

describe("cricket", () => {
  /** Fills whichever of the crease and the bowling is empty, the way the next-batter panels do. */
  function ready(m: CricketMatch, d: Dice): CricketMatch {
    let s = cricketState(m).current!;
    if (s.closed) return m;
    if (s.needsBatter) {
      const out = new Set(s.batting.filter((b) => b.out).map((b) => b.playerId));
      const at = [s.strikerId, s.nonStrikerId];
      const waiting = m.sides[s.battingSide].players.filter((p) => !out.has(p.id) && !at.includes(p.id));
      const striker = s.strikerId ?? waiting.shift()?.id;
      const other = s.nonStrikerId ?? waiting.shift()?.id;
      m = setBatters(m, S, striker!, other as string);
      s = cricketState(m).current!;
    }
    if (!s.bowlerId) m = setBowler(m, S, d.one(availableBowlers(m, s).filter((b) => !b.reason)).playerId);
    return m;
  }

  function delivery(d: Dice, freeHit: boolean, strikerId: string, nonStrikerId?: string): NewBall {
    const extra = d.chance(0.18) ? d.one(["wide", "no_ball", "bye", "leg_bye"] as const) : undefined;
    const ball: NewBall = { extra };
    if (extra === "wide" || extra === "bye" || extra === "leg_bye") ball.extraRuns = extra === "wide" ? d.upTo(3) : 1 + d.upTo(4);
    else ball.batRuns = d.one([0, 0, 0, 1, 1, 2, 3, 4, 6]);
    if (!extra && ball.batRuns === 4) ball.boundary = "four";
    if (!extra && ball.batRuns === 6) ball.boundary = "six";
    if (d.chance(0.12) && !ball.boundary) {
      const ways: Dismissal["how"][] =
        extra === "wide" ? ["run_out", "stumped"] : extra === "no_ball" || freeHit ? ["run_out"] : extra ? ["run_out"] : ["bowled", "caught", "lbw", "stumped", "run_out"];
      const how = d.one(freeHit ? ways.filter((w) => FREE_HIT_WICKETS.includes(w)) : ways);
      if (how) {
        if (how !== "run_out" && !extra) ball.batRuns = 0;
        ball.wicket = { how, playerId: how === "run_out" && nonStrikerId && d.chance(0.5) ? nonStrikerId : strikerId } as Dismissal;
      }
    }
    return ball;
  }

  it.each(seeds)("game %i adds up", (seed) => {
    const d = dice(seed);
    const players = 2 + d.upTo(10);
    const overs = 1 + d.upTo(6);
    const last = d.chance(0.2);
    let m = createCricketMatch({
      title: "Any",
      venue: "",
      livestreamUrl: "",
      rules: { ...CRICKET_RULES, oversPerInnings: overs, playersPerSide: players, maxOversPerBowler: 0, powerplayOvers: 0, lastManStands: last },
      sides: { A: { name: "Patna", players: squad("A", players) }, B: { name: "Ranchi", players: squad("B", players) } },
      organiser: S,
    });
    m = startCricketMatch(setToss(m, S, d.one(["A", "B"]), d.one(["bat", "bowl"])), S);

    const totals: number[] = [];
    for (let innings = 1; innings <= 2; innings++) {
      if (innings === 2) m = startNextInnings(m, S);
      const books = { runs: 0, wickets: 0, legal: 0, bowler: 0, faced: 0 };
      const target = innings === 2 ? totals[0] + 1 : Infinity;
      for (let guard = 0; guard < 400; guard++) {
        m = ready(m, d);
        const before = cricketState(m).current!;
        if (before.closed) break;
        const ball = delivery(d, before.freeHit, before.strikerId!, before.nonStrikerId);
        m = recordBall(m, S, ball).match;

        const off = (ball.batRuns ?? 0) + (ball.extraRuns ?? 0);
        const penalty = ball.extra === "wide" || ball.extra === "no_ball" ? 1 : 0;
        books.runs += off + penalty;
        books.bowler += ball.extra === "bye" || ball.extra === "leg_bye" ? 0 : off + penalty;
        books.legal += penalty ? 0 : 1;
        books.faced += ball.extra === "wide" ? 0 : 1;
        books.wickets += ball.wicket ? 1 : 0;

        const s = cricketState(m).innings[innings - 1];
        const where = `seed ${seed}, innings ${innings}, ball ${guard + 1}`;
        expect([s.runs, s.wickets, s.legalBalls], where).toEqual([books.runs, books.wickets, books.legal]);
        expect(s.batting.reduce((n, b) => n + b.runs, 0) + s.extras.total, `${where}: batters and extras`).toBe(books.runs);
        expect(s.batting.reduce((n, b) => n + b.balls, 0), `${where}: balls faced`).toBe(books.faced);
        expect(s.bowling.reduce((n, b) => n + b.runs, 0), `${where}: runs off the bowlers`).toBe(books.bowler);
        expect(s.bowling.reduce((n, b) => n + b.legalBalls, 0), `${where}: balls bowled`).toBe(books.legal);
        expect(s.overSummaries.reduce((n, o) => n + o.runs, 0), `${where}: over by over`).toBe(books.runs);
        expect(s.fallOfWickets, where).toHaveLength(books.wickets);

        const allOut = books.wickets >= (last ? players : players - 1);
        const over = allOut || books.legal >= overs * 6 || books.runs >= target;
        expect(s.closed, `${where}: is it over`).toBe(over);
        if (!s.closed && !s.needsBatter && !s.alone) expect(s.strikerId).not.toBe(s.nonStrikerId);
      }
      totals.push(books.runs);
    }

    const end = cricketState(m);
    const first = end.innings[0].battingSide;
    const second = first === "A" ? "B" : "A";
    expect(end.complete).toBe(true);
    expect(end.winner).toBe(totals[1] > totals[0] ? second : totals[1] < totals[0] ? first : null);
    expect(end.tied).toBe(totals[0] === totals[1]);
  });

  it.each(seeds.slice(0, 20))("game %i can be taken all the way back to nothing", (seed) => {
    const d = dice(seed);
    let m = createCricketMatch({
      title: "Any",
      venue: "",
      livestreamUrl: "",
      rules: { ...CRICKET_RULES, oversPerInnings: 3, maxOversPerBowler: 0, powerplayOvers: 0 },
      sides: { A: { name: "Patna", players: squad("A", 11) }, B: { name: "Ranchi", players: squad("B", 11) } },
      organiser: S,
    });
    m = startCricketMatch(setToss(m, S, "A", "bat"), S);
    const scores: number[] = [];
    for (let i = 0; i < 15; i++) {
      m = ready(m, d);
      const s = cricketState(m).current!;
      if (s.closed) break;
      if (scores.length === 0) scores.push(0);
      m = recordBall(m, S, delivery(d, s.freeHit, s.strikerId!, s.nonStrikerId)).match;
      scores.push(cricketState(m).innings[0].runs);
    }
    for (let guard = 0; guard < 200; guard++) {
      if (!nextCricketUndo(m)) break;
      m = stepBackCricket(m, S);
      // Every score on the way down is one that was really on the board.
      expect(scores).toContain(cricketState(m).current!.runs);
      while (scores.length > 1 && scores.at(-1)! > cricketState(m).current!.runs) scores.pop();
      expect(cricketState(m).current!.runs).toBeGreaterThanOrEqual(scores.at(-1)!);
    }
    const s = cricketState(m).innings[0];
    expect([s.runs, s.wickets, s.legalBalls, s.extras.total]).toEqual([0, 0, 0, 0]);
    expect(s.strikerId).toBeUndefined();
  });
});

describe("kabaddi", () => {
  it.each(seeds)("game %i adds up", (seed) => {
    const d = dice(seed);
    let m = createKabaddiMatch({
      title: "Any",
      venue: "",
      livestreamUrl: "",
      rules: { ...KABADDI_RULES },
      sides: { A: { name: "Patna", players: squad("A", 7) }, B: { name: "Ranchi", players: squad("B", 7) } },
      organiser: S,
    } as never);
    m = startKabaddiMatch(setFirstRaider(m, S, "A"), S);

    const R = KABADDI_RULES;
    const score = { A: 0, B: 0 };
    const mat = { A: 7, B: 7 };
    const dry = { A: 0, B: 0 };
    let raider: "A" | "B" = "A";
    for (let i = 0; i < 80; i++) {
      const other: "A" | "B" = raider === "A" ? "B" : "A";
      const touches = d.chance(0.45) ? Math.min(mat[other], 1 + d.upTo(3)) : 0;
      const bonus = mat[other] >= R.bonusMinDefenders && d.chance(0.25);
      const caught = d.chance(0.25);
      m = recordRaid(m, S, { touches, bonus, raiderOut: caught }).match;

      // The same raid, kept by hand.
      const nothing = !touches && !bonus && !caught;
      const mustScore = dry[raider] >= R.doOrDieAfter;
      const defenders = mat[other];
      score[raider] += touches + (bonus ? 1 : 0);
      mat[other] -= touches;
      mat[raider] = Math.min(7, mat[raider] + touches);
      if (caught || (nothing && mustScore)) {
        score[other] += caught && defenders <= R.superTackleAt ? R.superTacklePoints : 1;
        mat[raider] -= 1;
        mat[other] = Math.min(7, mat[other] + 1);
      }
      for (const [side, them] of [["A", "B"], ["B", "A"]] as const) {
        if (mat[side] <= 0) {
          score[them] += R.allOutPoints;
          mat[side] = 7;
        }
      }
      dry[raider] = nothing && !mustScore ? dry[raider] + 1 : 0;
      raider = other;

      const s = kabaddiState(m);
      expect([s.score, s.onMat, s.nextRaider], `seed ${seed}, raid ${i + 1}`).toEqual([score, mat, raider]);
    }
    for (const e of [...m.events].reverse()) m = undoLastKabaddi(m, e.id, S);
    expect(kabaddiState(m).score).toEqual({ A: 0, B: 0 });
  });
});

describe("football", () => {
  it.each(seeds)("game %i adds up", (seed) => {
    const d = dice(seed);
    let m = createFootballMatch({
      title: "Any",
      venue: "",
      livestreamUrl: "",
      rules: { ...FOOTBALL_RULES },
      sides: { A: { name: "Patna", players: squad("A", 16) }, B: { name: "Ranchi", players: squad("B", 16) } },
      organiser: S,
    } as never);
    m = startFootballMatch(setKickOff(m, S, "A"), S);

    const goals = { A: 0, B: 0 };
    const on = { A: new Set(m.sides.A.players.slice(0, 11).map((p) => p.id)), B: new Set(m.sides.B.players.slice(0, 11).map((p) => p.id)) };
    const bench = { A: m.sides.A.players.slice(11).map((p) => p.id), B: m.sides.B.players.slice(11).map((p) => p.id) };
    const yellow = new Set<string>();
    const subs = { A: 0, B: 0 };
    for (let i = 0; i < 40; i++) {
      const side = d.one(["A", "B"] as const);
      const player = d.one([...on[side]]);
      const what = d.upTo(6);
      if (what <= 2) {
        m = recordGoal(m, S, { side, scorerId: player }).match;
        goals[side]++;
      } else if (what === 3 || (what === 4 && !d.chance(0.3))) {
        m = recordCard(m, S, { side, playerId: player, colour: "yellow" });
        if (yellow.has(player)) on[side].delete(player);
        yellow.add(player);
      } else if (what === 4) {
        m = recordCard(m, S, { side, playerId: player, colour: "red" });
        on[side].delete(player);
      } else if (subs[side] < FOOTBALL_RULES.substitutions && bench[side].length) {
        const comingOn = bench[side].shift()!;
        m = recordSubstitution(m, S, { side, offId: player, onId: comingOn });
        on[side].delete(player);
        on[side].add(comingOn);
        subs[side]++;
      }
      const s = footballState(m);
      const where = `seed ${seed}, entry ${i + 1}`;
      expect(s.score, where).toEqual(goals);
      for (const x of ["A", "B"] as const) {
        expect(new Set(s.sides[x].onPitch), `${where}: on the pitch`).toEqual(on[x]);
        expect(s.sides[x].subsLeft, where).toBe(FOOTBALL_RULES.substitutions - subs[x]);
      }
      if (on.A.size < 7 || on.B.size < 7) break;
    }
    for (const e of [...m.events].reverse()) m = undoLastFootball(m, e.id, S);
    expect(footballState(m).score).toEqual({ A: 0, B: 0 });
  });
});
