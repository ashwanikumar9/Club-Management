/**
 * An athlete's record across events.
 *
 * Built straight from the athletics documents rather than from the shared ledger, and deliberately
 * so. `LedgerRows` is built around two sides, a winner and points for and against; an athletics
 * event has a field of N and a mark. Forcing it through that projection would mean inventing a
 * `won`, a `pointsFor` and an opponent for every race — three fabrications, in a read model whose
 * whole value is that the team sports can trust it.
 *
 * So athletics keeps its own career, and the personal best is the number that matters: in this
 * sport a career is not a win-loss record, it is what you have run, jumped and thrown.
 */
import { athleticsState } from "./engine";
import { formatMark, formatTime } from "./rules";
import { lowerIsBetter, type AthleticsEvent, type Discipline } from "./types";

export interface EventBest {
  /** The event as the organiser named it: "100 m", "Shot put". */
  event: string;
  discipline: Discipline;
  /** Milliseconds for a race, centimetres for a field event, points for a combined one. */
  value: number;
  /** The mark as it is written. */
  mark: string;
  /** When it was set, and where. */
  at: string;
  venue?: string;
  eventId: string;
  /** Over the wind limit: a real performance, but not a record. */
  windAssisted?: boolean;
}

export interface AthleticsCareer {
  cardId: string;
  events: number;
  /** Finishes in the first three, which is how a club counts a season. */
  podiums: number;
  wins: number;
  /** Did not finish, did not start, or disqualified. */
  nonFinishes: number;
  /** One per event contested, best first by recency. */
  bests: EventBest[];
}

/**
 * Whether a new mark beats the one on record.
 *
 * The direction depends on the event, which is the whole reason this is a function: a faster 100m
 * is a smaller number and a longer throw is a bigger one, and a single comparison would get one of
 * them backwards.
 */
const beats = (discipline: Discipline, candidate: number, best: number) =>
  lowerIsBetter(discipline) ? candidate < best : candidate > best;

export function athleticsCareer(events: AthleticsEvent[], cardId: string): AthleticsCareer {
  const career: AthleticsCareer = {
    cardId,
    events: 0,
    podiums: 0,
    wins: 0,
    nonFinishes: 0,
    bests: [],
  };
  const bestByEvent = new Map<string, EventBest>();

  for (const event of events) {
    if (event.status !== "closed") continue;
    const athlete = event.athletes.find((a) => a.cardId === cardId);
    if (!athlete) continue;
    career.events += 1;

    const placing = athleticsState(event).overall.find((p) => p.athleteId === athlete.id);
    if (!placing) continue;
    if (placing.status !== "ok") {
      career.nonFinishes += 1;
      continue;
    }
    if (placing.place === 1) career.wins += 1;
    if (placing.place !== null && placing.place <= 3) career.podiums += 1;

    const { discipline } = event.rules;
    const value = discipline === "combined" ? placing.points : lowerIsBetter(discipline) ? placing.ms : placing.cm;
    if (value === null || value === undefined) continue;

    const candidate: EventBest = {
      event: event.name,
      discipline,
      value,
      mark: placing.mark,
      at: event.updatedAt,
      venue: event.venue || undefined,
      eventId: event.id,
      windAssisted: placing.windAssisted,
    };
    const current = bestByEvent.get(event.name);
    if (!current || beats(discipline, value, current.value)) bestByEvent.set(event.name, candidate);
  }

  career.bests = [...bestByEvent.values()].sort((a, b) => b.at.localeCompare(a.at));
  return career;
}

/** "PB 11.98 in the 100 m" — the line an athlete's card leads with. */
export function athleticsCareerLine(career: AthleticsCareer): string {
  const best = career.bests[0];
  if (!best) return "";
  return `${best.mark} in the ${best.event}`;
}

export { formatMark, formatTime };
