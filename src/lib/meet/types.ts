import type { AnySport } from "../sports";
import type { MatchFormat } from "../rally/types";

/** One competition inside a sports meet, e.g. "Badminton · Men's singles". Each is played as its own tournament. */
export interface MeetEvent {
  id: string;
  /** Any sport the app scores, not only the rally ones: a school meet has kabaddi in it. */
  sport: AnySport;
  format: MatchFormat;
  name: string;
  /**
   * The tournament this event is played as — for every sport but athletics.
   *
   * Optional because athletics does not fit: a 100 metres is a field of athletes ranked against the
   * clock, not a bracket of fixtures between two sides, so it is an athletics event rather than a
   * tournament. Exactly one of these two is set.
   */
  tournamentId?: string;
  /** The athletics event this is, when the sport is athletics. */
  athleticsId?: string;
  /** People who run this event like the organiser (approve its registrations, manage its tournament). */
  admins: string[];
  /** Organiser's form for this event (player details, fees); falls back to the meet's form. */
  formUrl?: string;
}

/** A multi-sport event: several sports / events under one name, with team registration by link. */
export interface Meet {
  id: string;
  name: string;
  venue: string;
  city: string;
  startDate: string;
  endDate: string;
  organiser: string;
  events: MeetEvent[];
  registration: {
    open: boolean;
    /** Google Form (or any link) teams fill in before sending their request. */
    formUrl?: string;
    /** Fees, deadline, rules: shown to teams on the registration page. */
    info?: string;
  };
  /**
   * How placings become team points.
   *
   * A school sports day is not won by an individual; it is won by a house. `placePoints[0]` is what
   * first place is worth, `[1]` second, and so on, so 5-3-1 is `[5, 3, 1]`. Without this a meet is
   * only a list of races, which is the thing it most obviously should not be.
   */
  scoring?: { placePoints: number[] };
  /** Kept empty: write access to the meet itself is the organiser's (database rules read this field). */
  scorers: string[];
  createdAt: string;
  version: number;
}

export type RegistrationStatus = "pending" | "approved" | "rejected";

/** A team's request to enter one event of a meet. Visible only to its captain and the event's managers. */
export interface Registration {
  id: string;
  meetId: string;
  eventId: string;
  /** Identity (mobile / email) of the person who sent it. */
  captain: string;
  teamName: string;
  players: { name: string; cardId?: string }[];
  /** The saved team the captain picked (team events). */
  teamId?: string;
  /** Phone or email the organiser can reach the team on, if different from the captain's sign-in. */
  contact?: string;
  note?: string;
  /** The captain confirmed filling in the organiser's form. */
  formDone: boolean;
  status: RegistrationStatus;
  reason?: string;
  decidedBy?: string;
  decidedAt?: string;
  /** Tournament entry created on approval. */
  entryId?: string;
  createdAt: string;
  version: number;
}

/**
 * The tournaments behind a meet's events.
 *
 * Athletics events have none, so every reader that maps events to tournaments has to skip them.
 * This exists so they all skip them the same way rather than each remembering to.
 */
export const eventTournamentIds = (meet: { events: MeetEvent[] }): string[] =>
  meet.events.map((e) => e.tournamentId).filter((id): id is string => !!id);
