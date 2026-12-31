/**
 * Working out an athletics result from the marks.
 *
 * Three ranking problems, each genuinely different:
 *
 *  - **A race** sorts on the clock, with the non-finishers below everyone who finished. DNF, DNS
 *    and DQ are not slow times; they are not times at all, so they never compare as numbers.
 *  - **A horizontal event** sorts on the best valid attempt, and a tie is broken by the *second*
 *    best — so every attempt has to be kept, not just the best.
 *  - **A vertical event** does not sort on a number at all. Two athletes who both cleared 1.95 are
 *    separated by who failed less: first by failures at that height, then by failures in the whole
 *    competition. This is the countback, it is the thing scoring software most often gets wrong,
 *    and getting it wrong changes who wins.
 *
 * Everything is derived from the mark log, so an undo cannot leave a placing stranded.
 */
import {
  lowerIsBetter,
  type AthleticsEvent,
  type AthleticsMark,
  type AttemptMark,
  type HeightMark,
  type MarkStatus,
  type Round,
  type StatusMark,
  type TimeMark,
} from "./types";

type LiveMark = Exclude<AthleticsMark, { kind: "undo" }>;

/** Marks an undo has cancelled, and the undos themselves, are skipped everywhere. */
export function activeMarks(marks: AthleticsMark[]): LiveMark[] {
  const undone = new Set(marks.filter((m) => m.kind === "undo").map((m) => m.targetId));
  return marks
    .filter((m): m is LiveMark => m.kind !== "undo" && !undone.has(m.id))
    .sort((a, b) => a.order - b.order);
}

export const lastUndoable = (marks: AthleticsMark[]) => activeMarks(marks).at(-1)?.id;

export interface AttemptView {
  attempt: number;
  cm: number | null;
  result: "mark" | "foul" | "pass";
  wind?: number;
}

export interface HeightView {
  heightCm: number;
  /** "O" cleared, "XO" failed once then cleared, "XXX" out, "-" passed. */
  notation: string;
  cleared: boolean;
  failures: number;
}

export interface Placing {
  athleteId: string;
  bib: string;
  name: string;
  club?: string;
  cardId?: string;
  /** 1, 2, 3… Equal marks share a place, and the next place is skipped. */
  place: number | null;
  status: MarkStatus;
  /** The time in milliseconds, for a race. */
  ms?: number | null;
  /** The best distance or height in centimetres. */
  cm?: number | null;
  /** The mark as it is written: "10.49", "7.42", "DNF". */
  mark: string;
  wind?: number;
  /** Every attempt, for a horizontal event. */
  attempts?: AttemptView[];
  /** Every height, for a vertical event. */
  heights?: HeightView[];
  /** Total failures across the competition, which is the second countback. */
  failures?: number;
  /** Out of the competition: three failures at a height, or a withdrawal. */
  eliminated?: boolean;
  lane?: number;
  /** Over the wind limit: the mark stands but cannot be a record. */
  windAssisted?: boolean;
}

export interface RoundResult {
  round: Round;
  placings: Placing[];
  /** True once every athlete in the round has a final mark or a status. */
  complete: boolean;
}

export interface AthleticsState {
  rounds: RoundResult[];
  /** The round being contested now, or the last one if the event is over. */
  current: RoundResult | null;
  /** The event's result: the final if there is one, otherwise everything merged. */
  overall: Placing[];
  /** One line: who won and with what. */
  status: string;
  complete: boolean;
}

const statusWord = (s: MarkStatus) => (s === "dnf" ? "DNF" : s === "dns" ? "DNS" : s === "dq" ? "DQ" : "");

import { formatMark, formatTime, windAssisted } from "./rules";

/**
 * The notation an official writes in the box for one height: O, XO, XXO, XXX, or a dash.
 *
 * Read straight off the attempts in order, because that string *is* the record — a stored "cleared
 * at 1.95" loses how many times they hit the bar first, and that is exactly what separates them
 * from the next athlete.
 */
function heightNotation(attempts: HeightMark[]): HeightView | null {
  if (attempts.length === 0) return null;
  const sorted = [...attempts].sort((a, b) => a.attempt - b.attempt);
  if (sorted.every((a) => a.result === "pass")) {
    return { heightCm: sorted[0].heightCm, notation: "–", cleared: false, failures: 0 };
  }
  let notation = "";
  let cleared = false;
  let failures = 0;
  for (const a of sorted) {
    if (a.result === "pass") {
      notation += "–";
    } else if (a.result === "clear") {
      notation += "O";
      cleared = true;
      break;
    } else {
      notation += "X";
      failures += 1;
    }
  }
  return { heightCm: sorted[0].heightCm, notation, cleared, failures };
}

/** Ranks a race: finishers by the clock, then DNF, DNS and DQ, which are not times. */
function rankRace(rows: Placing[]): Placing[] {
  const finished = rows.filter((r) => r.status === "ok" && r.ms !== null && r.ms !== undefined);
  const rest = rows.filter((r) => !(r.status === "ok" && r.ms !== null && r.ms !== undefined));
  finished.sort((a, b) => (a.ms ?? 0) - (b.ms ?? 0));
  assignPlaces(finished, (r) => r.ms ?? null);
  // A DNS is further from a result than a DNF, and a DQ is its own thing; this is the order a
  // result sheet prints them in.
  const weight: Record<MarkStatus, number> = { ok: 0, dnf: 1, dq: 2, dns: 3 };
  rest.sort((a, b) => weight[a.status] - weight[b.status]);
  for (const r of rest) r.place = null;
  return [...finished, ...rest];
}

/**
 * Ranks a horizontal event: best attempt, then second best.
 *
 * The second-best tiebreak is in the rules and it is not decoration — two throwers on 18.29 are
 * genuinely separated by what else they threw, and a result that declares them equal is wrong.
 */
function rankHorizontal(rows: Placing[]): Placing[] {
  const valid = rows.filter((r) => r.status === "ok" && r.cm !== null && r.cm !== undefined);
  const rest = rows.filter((r) => !(r.status === "ok" && r.cm !== null && r.cm !== undefined));
  const sortedMarks = (r: Placing) =>
    (r.attempts ?? [])
      .filter((a) => a.result === "mark" && a.cm !== null)
      .map((a) => a.cm as number)
      .sort((x, y) => y - x);

  valid.sort((a, b) => {
    const am = sortedMarks(a);
    const bm = sortedMarks(b);
    for (let i = 0; i < Math.max(am.length, bm.length); i++) {
      const diff = (bm[i] ?? -1) - (am[i] ?? -1);
      if (diff !== 0) return diff;
    }
    return 0;
  });
  // Two athletes are only equal once every one of their attempts matches.
  assignPlaces(valid, (r) => sortedMarks(r).join(","));
  for (const r of rest) r.place = null;
  return [...valid, ...rest];
}

/**
 * Ranks a vertical event by the countback.
 *
 * 1. the highest bar cleared
 * 2. fewer failures at that height
 * 3. fewer failures in the whole competition
 *
 * Still level after all three and it is a genuine tie, except for first place, where the rules call
 * for a jump-off. This reports the tie; it does not invent a winner.
 */
function rankVertical(rows: Placing[]): Placing[] {
  const valid = rows.filter((r) => r.status === "ok" && r.cm !== null && r.cm !== undefined);
  const rest = rows.filter((r) => !(r.status === "ok" && r.cm !== null && r.cm !== undefined));

  const failuresAtBest = (r: Placing) =>
    (r.heights ?? []).find((h) => h.heightCm === r.cm)?.failures ?? 0;

  valid.sort(
    (a, b) =>
      (b.cm ?? 0) - (a.cm ?? 0) ||
      failuresAtBest(a) - failuresAtBest(b) ||
      (a.failures ?? 0) - (b.failures ?? 0),
  );
  assignPlaces(valid, (r) => `${r.cm}-${failuresAtBest(r)}-${r.failures}`);
  for (const r of rest) r.place = null;
  return [...valid, ...rest];
}

/** Equal performances share a place and the next one is skipped: 1, 2, 2, 4. */
function assignPlaces(rows: Placing[], key: (row: Placing) => unknown): void {
  let place = 0;
  let previous: unknown;
  rows.forEach((row, index) => {
    const value = key(row);
    if (index === 0 || value !== previous) place = index + 1;
    row.place = place;
    previous = value;
  });
}

/** One round, worked out from its marks. */
function buildRound(event: AthleticsEvent, round: Round, marks: LiveMark[]): RoundResult {
  const { rules } = event;
  const mine = marks.filter((m) => m.roundId === round.id);
  const rows: Placing[] = round.athleteIds.map((athleteId) => {
    const athlete = event.athletes.find((a) => a.id === athleteId);
    const base: Placing = {
      athleteId,
      bib: athlete?.bib ?? "",
      name: athlete?.name ?? "Unknown",
      club: athlete?.club,
      cardId: athlete?.cardId,
      place: null,
      status: "ok",
      mark: "—",
      lane: round.lanes[athleteId],
    };

    const status = mine.find((m): m is StatusMark => m.kind === "status" && m.athleteId === athleteId);
    if (status) {
      base.status = status.status;
      base.mark = statusWord(status.status);
    }

    if (rules.discipline === "vertical") {
      const heights = mine.filter((m): m is HeightMark => m.kind === "height" && m.athleteId === athleteId);
      const byHeight = new Map<number, HeightMark[]>();
      for (const h of heights) byHeight.set(h.heightCm, [...(byHeight.get(h.heightCm) ?? []), h]);
      const views = [...byHeight.keys()]
        .sort((a, b) => a - b)
        .map((cm) => heightNotation(byHeight.get(cm)!))
        .filter((v): v is HeightView => v !== null);
      base.heights = views;
      base.failures = views.reduce((n, v) => n + v.failures, 0);
      const best = views.filter((v) => v.cleared).map((v) => v.heightCm);
      base.cm = best.length > 0 ? Math.max(...best) : null;
      base.mark = base.status === "ok" ? formatMark(base.cm) : statusWord(base.status);
      // Three failures at one height ends it — unless they cleared a later bar, which can happen
      // when the attempts at a height are spread around a pass.
      const out = views.some((v) => !v.cleared && v.failures >= rules.failuresAllowed);
      base.eliminated = out || base.status !== "ok";
      if (base.cm === null && out) base.mark = "NH";
      return base;
    }

    if (rules.discipline === "horizontal") {
      const attempts = mine
        .filter((m): m is AttemptMark => m.kind === "attempt" && m.athleteId === athleteId)
        .sort((a, b) => a.attempt - b.attempt)
        .map<AttemptView>((a) => ({ attempt: a.attempt, cm: a.cm, result: a.result, wind: a.wind }));
      base.attempts = attempts;
      const valid = attempts.filter((a) => a.result === "mark" && a.cm !== null).map((a) => a.cm as number);
      base.cm = valid.length > 0 ? Math.max(...valid) : null;
      const bestAttempt = attempts.find((a) => a.cm === base.cm && a.result === "mark");
      base.wind = bestAttempt?.wind;
      base.windAssisted = windAssisted(base.wind, rules.windLimit) && rules.windLegal;
      if (base.status === "ok") {
        // Every attempt a foul is NM — no mark — not a zero, which would sort as a performance.
        base.mark = base.cm !== null ? formatMark(base.cm) : attempts.length > 0 ? "NM" : "—";
      }
      return base;
    }

    const time = mine.find((m): m is TimeMark => m.kind === "time" && m.athleteId === athleteId);
    if (time) {
      base.ms = time.ms;
      if (time.status !== "ok") base.status = time.status;
      base.mark = time.status === "ok" ? formatTime(time.ms) : statusWord(time.status);
    }
    base.wind = round.wind;
    base.windAssisted = windAssisted(round.wind, rules.windLimit) && rules.windLegal;
    return base;
  });

  const placings =
    rules.discipline === "vertical"
      ? rankVertical(rows)
      : rules.discipline === "horizontal"
        ? rankHorizontal(rows)
        : rankRace(rows);

  const complete =
    rows.length > 0 && rows.every((r) => r.status !== "ok" || r.mark !== "—");

  return { round, placings, complete };
}

export function athleticsState(event: AthleticsEvent): AthleticsState {
  const marks = activeMarks(event.marks);
  const rounds = [...event.rounds]
    .sort((a, b) => a.number - b.number)
    .map((round) => buildRound(event, round, marks));

  const final = rounds.find((r) => r.round.kind === "final");
  const current =
    rounds.find((r) => r.round.status === "live") ??
    rounds.find((r) => !r.complete) ??
    rounds.at(-1) ??
    null;

  // With a final, that is the result. Without one, every heat merged and ranked together, which is
  // how a one-round school meet works.
  const overall = final
    ? final.placings
    : rankAll(event, rounds.flatMap((r) => r.placings));

  return {
    rounds,
    current,
    overall,
    status: describeStatus(event, overall, rounds),
    complete: event.status === "closed" || (rounds.length > 0 && rounds.every((r) => r.complete)),
  };
}

/** Merges the heats into one result, re-ranked as a single field. */
function rankAll(event: AthleticsEvent, rows: Placing[]): Placing[] {
  const copy = rows.map((r) => ({ ...r }));
  return event.rules.discipline === "vertical"
    ? rankVertical(copy)
    : event.rules.discipline === "horizontal"
      ? rankHorizontal(copy)
      : rankRace(copy);
}

function describeStatus(event: AthleticsEvent, overall: Placing[], rounds: RoundResult[]): string {
  if (event.status === "scheduled") return "Not started";
  const winner = overall.find((p) => p.place === 1);
  const done = rounds.length > 0 && rounds.every((r) => r.complete);
  if (winner && (done || event.status === "closed")) {
    const equal = overall.filter((p) => p.place === 1).length > 1;
    if (equal) return `Tied for first on ${winner.mark}`;
    return `${winner.name} won in ${winner.mark}`;
  }
  const live = rounds.find((r) => r.round.status === "live");
  if (live) return `${live.round.name} under way`;
  return "In progress";
}

/**
 * Who goes through to the next round: the first N of each heat, then the fastest losers.
 *
 * "q" for a place and "Q" for a time is the convention on a result sheet, and the two are counted
 * separately because a fastest loser is not the same achievement as winning your heat.
 */
export function qualifiers(event: AthleticsEvent, state: AthleticsState): { athleteId: string; how: "place" | "time" }[] {
  const { qualifyByPlace, qualifyByTime } = event.rules;
  if (qualifyByPlace === 0 && qualifyByTime === 0) return [];
  const heats = state.rounds.filter((r) => r.round.kind === "heat");
  if (heats.length === 0) return [];

  const out: { athleteId: string; how: "place" | "time" }[] = [];
  const taken = new Set<string>();
  for (const heat of heats) {
    for (const p of heat.placings.filter((x) => x.place !== null && x.place <= qualifyByPlace)) {
      out.push({ athleteId: p.athleteId, how: "place" });
      taken.add(p.athleteId);
    }
  }
  const rest = heats
    .flatMap((h) => h.placings)
    .filter((p) => !taken.has(p.athleteId) && p.status === "ok" && p.place !== null);
  const better = lowerIsBetter(event.rules.discipline)
    ? (a: Placing, b: Placing) => (a.ms ?? Infinity) - (b.ms ?? Infinity)
    : (a: Placing, b: Placing) => (b.cm ?? -1) - (a.cm ?? -1);
  rest.sort(better);
  for (const p of rest.slice(0, qualifyByTime)) out.push({ athleteId: p.athleteId, how: "time" });
  return out;
}

/** Whose attempt it is next in a horizontal event: everyone takes attempt 1 before anyone takes 2. */
export function nextAttempt(event: AthleticsEvent, result: RoundResult): { athleteId: string; attempt: number } | null {
  if (event.rules.discipline !== "horizontal") return null;
  for (let attempt = 1; attempt <= event.rules.attempts; attempt++) {
    for (const p of result.placings) {
      if (p.status !== "ok") continue;
      if (!(p.attempts ?? []).some((a) => a.attempt === attempt)) {
        return { athleteId: p.athleteId, attempt };
      }
    }
  }
  return null;
}

/**
 * Where the bar is, and who is still jumping at it.
 *
 * The bar moves up when the *field* has finished with a height, not when the first athlete has had
 * a go at it. An earlier version advanced on the first attempt, which quietly sent an athlete's
 * second and third jumps to the next bar up — they still counted, against a height they never
 * attempted, and the card came out wrong in a way nobody would notice until the countback.
 *
 * An athlete has finished with a height once they have cleared it, passed it, or failed the
 * allowed number of times at it.
 */
export function barStatus(event: AthleticsEvent, result: RoundResult): { heightCm: number | null; remaining: Placing[] } {
  const heights = event.heights ?? [];
  const live = result.placings.filter((p) => !p.eliminated && p.status === "ok");

  const doneWith = (p: Placing, heightCm: number) => {
    const view = (p.heights ?? []).find((h) => h.heightCm === heightCm);
    if (!view) return false;
    return view.cleared || view.notation.includes("–") || view.failures >= event.rules.failuresAllowed;
  };

  const current = heights.find((h) => live.some((p) => !doneWith(p, h)));
  // Past the last height set, the bar sits at the highest one so the screen still reads sensibly.
  const fallback = heights.length > 0 ? heights[heights.length - 1] : null;
  // Only those who still have a jump at this bar are offered it.
  const atBar = current === undefined ? [] : live.filter((p) => !doneWith(p, current));
  return { heightCm: current ?? fallback, remaining: current === undefined ? [] : atBar };
}
