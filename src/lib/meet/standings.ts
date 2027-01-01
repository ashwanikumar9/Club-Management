/**
 * House points for a sports meet.
 *
 * A school sports day is not won by an individual. Twenty races are run and somebody hands a cup to
 * a house, which means turning placings into points and adding them up — and nothing in the app did
 * that, so a meet was only a list of races.
 *
 * Points come from the meet's own `scoring.placePoints`: `[5, 3, 1]` is the common 5-3-1. A place
 * past the end of that list scores nothing, which is how most meets run it.
 *
 * Only closed events count. A half-scored 100 metres has a leader, and showing a house top of the
 * table on the strength of a race still being run is how a scoreboard loses people's trust.
 */
import { athleticsState } from "../athletics/engine";
import type { AthleticsEvent } from "../athletics/types";
import type { Meet } from "./types";

/** 5-3-1, the usual school meet scale, used when the organiser has not set one. */
export const DEFAULT_PLACE_POINTS = [5, 3, 1];

export interface HouseRow {
  /** The club or house, as entered on the athletes. */
  name: string;
  points: number;
  firsts: number;
  seconds: number;
  thirds: number;
  /** Athletes from this house who placed, and in what. */
  scorers: { name: string; event: string; place: number; points: number; mark: string }[];
  place: number;
}

export interface MeetStandings {
  rows: HouseRow[];
  /** How many of the meet's athletics events have been counted, and how many there are. */
  counted: number;
  total: number;
  placePoints: number[];
  /** True when no athlete has a club set, so there are no houses to add up. */
  noHouses: boolean;
}

const pointsFor = (place: number, scale: number[]) => scale[place - 1] ?? 0;

export function meetStandings(meet: Meet, events: AthleticsEvent[]): MeetStandings {
  const scale = meet.scoring?.placePoints?.length ? meet.scoring.placePoints : DEFAULT_PLACE_POINTS;
  const ids = new Set(meet.events.map((e) => e.athleticsId).filter(Boolean));
  const mine = events.filter((e) => ids.has(e.id));
  const closed = mine.filter((e) => e.status === "closed");

  const houses = new Map<string, HouseRow>();
  let anyHouse = false;

  for (const event of closed) {
    const state = athleticsState(event);
    for (const placing of state.overall) {
      if (placing.place === null || placing.status !== "ok") continue;
      const points = pointsFor(placing.place, scale);
      const athlete = event.athletes.find((a) => a.id === placing.athleteId);
      const house = athlete?.club?.trim();
      if (!house) continue;
      anyHouse = true;
      // A place that scores nothing still does not belong in the table as a zero-point entry, but
      // the house itself does: fourth place is a result, and a house that only ever came fourth
      // should appear on nil rather than vanish.
      // "red" and "Red" are one house. Typed by three people on a sports field, they will be spelt both ways.
      const key = house.toLowerCase().replace(/\s+/g, " ");
      const row = houses.get(key) ?? {
        name: house,
        points: 0,
        firsts: 0,
        seconds: 0,
        thirds: 0,
        scorers: [],
        place: 0,
      };
      row.points += points;
      if (placing.place === 1) row.firsts += 1;
      if (placing.place === 2) row.seconds += 1;
      if (placing.place === 3) row.thirds += 1;
      if (points > 0) {
        row.scorers.push({
          name: placing.name,
          event: event.name,
          place: placing.place,
          points,
          mark: placing.mark,
        });
      }
      houses.set(key, row);
    }
  }

  const rows = [...houses.values()].sort(
    // Points, then who won more of the events — a house with three firsts is ahead of one that
    // accumulated the same total in second places, which is how a meet is usually read.
    (a, b) => b.points - a.points || b.firsts - a.firsts || b.seconds - a.seconds || a.name.localeCompare(b.name),
  );
  let place = 0;
  let previous: string | undefined;
  rows.forEach((row, i) => {
    const key = `${row.points}-${row.firsts}-${row.seconds}`;
    if (i === 0 || key !== previous) place = i + 1;
    row.place = place;
    previous = key;
    row.scorers.sort((x, y) => x.place - y.place || y.points - x.points);
  });

  return {
    rows,
    counted: closed.length,
    total: mine.length,
    placePoints: scale,
    noHouses: !anyHouse && closed.length > 0,
  };
}

/** "5-3-1", for showing the scale in a line. */
export const describePlacePoints = (scale: number[]) => scale.join("-");

/** Reads "5 3 1" or "5-3-1" from what an organiser typed. */
export function parsePlacePoints(text: string): number[] | null {
  const parts = text
    .split(/[\s,\-]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;
  const numbers = parts.map(Number);
  if (numbers.some((n) => Number.isNaN(n) || n < 0 || n > 1000)) return null;
  if (numbers.length > 10) return null;
  return numbers;
}
