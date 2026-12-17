/**
 * Who ran the match, and what the toss decided.
 *
 * Every scoring platform's match page opens on the same handful of facts — venue, date and time,
 * officials, toss, format — because that is what someone checks first, and what a result sheet has
 * to carry when it is handed in. None of it was recorded here, so none of it could be shown.
 *
 * Shared by all four sports: the words differ (referee, umpire, table official) but the shape does
 * not, and one shape means one editor and one Info tab rather than four of each.
 */

export interface Officials {
  /** The referee, or in a rally sport the umpire in the chair. */
  referee?: string;
  /** Assistant referees, line umpires, linesmen — whatever the sport calls them. */
  assistants?: string[];
  /** The table official keeping the official written record, who may not be the app's scorer. */
  tableOfficial?: string;
  /** "Match 31", "Quarter-final 2" — how the organiser numbered it on the day. */
  matchNumber?: string;
}

/** What the side winning the toss chose to do. Each sport names its own options. */
export interface TossRecord<Side extends string = string> {
  wonBy: Side;
  /** The choice, in the sport's own words: "to kick off", "to raid first", "to chase first". */
  chose: string;
}

const MAX = 80;

/** Trims and drops the empties, so an untouched form stores nothing rather than a bag of "". */
export function cleanOfficials(input: Officials): Officials | undefined {
  const text = (v: string | undefined) => {
    const t = (v ?? "").trim().slice(0, MAX);
    return t || undefined;
  };
  const assistants = (input.assistants ?? []).map((a) => a.trim().slice(0, MAX)).filter(Boolean);
  const out: Officials = {
    referee: text(input.referee),
    tableOfficial: text(input.tableOfficial),
    matchNumber: text(input.matchNumber),
    ...(assistants.length > 0 ? { assistants } : {}),
  };
  return Object.values(out).some((v) => v !== undefined) ? out : undefined;
}

/** True when there is nothing worth showing under an "Officials" heading. */
export function noOfficials(o: Officials | undefined): boolean {
  return !o || (!o.referee && !o.tableOfficial && !o.matchNumber && !(o.assistants ?? []).length);
}

/**
 * The date and time as a person reads it, from the parts the forms collect.
 *
 * The stored parts are a plain date and a plain time, deliberately: a match at 9am in Patna is at
 * 9am whatever timezone the phone reading it is in, and an ISO instant would quietly shift it.
 */
export function formatSchedule(schedule: { date?: string; time?: string; court?: string } | undefined): string {
  if (!schedule?.date && !schedule?.time) return "";
  const parts: string[] = [];
  if (schedule.date) {
    const [y, m, d] = schedule.date.split("-").map(Number);
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    parts.push(y && m && d ? `${d} ${months[m - 1]} ${y}` : schedule.date);
  }
  if (schedule.time) {
    const [h, min] = schedule.time.split(":").map(Number);
    if (Number.isFinite(h) && Number.isFinite(min)) {
      const suffix = h < 12 ? "AM" : "PM";
      const hour = h % 12 === 0 ? 12 : h % 12;
      parts.push(`${hour}:${String(min).padStart(2, "0")} ${suffix}`);
    } else parts.push(schedule.time);
  }
  return parts.join(", ");
}

/** "Bihar FC won the toss and chose to kick off." Empty when no toss was recorded. */
export function describeToss(toss: TossRecord | undefined, nameOf: (side: string) => string): string {
  if (!toss) return "";
  return `${nameOf(toss.wonBy)} won the toss and chose ${toss.chose}`;
}
