/**
 * Ball-by-ball commentary, written the way a neutral scorer would call it.
 *
 * Two rules, carried over from the other sports: name the player who did the thing, and never
 * write as though one side is the one to follow. "Sharma finds the gap at cover — four, and
 * Patna are 54 for 2" reads the same whichever side the viewer came for; "lovely shot, Patna
 * cruising" does not.
 *
 * Nothing in here invents detail. A scorer taps runs, an extra and a dismissal, and the words are
 * built from exactly that — so a four is "finds the boundary", never "slashed over point", which
 * would be made up.
 */
import { ballNotation, isLegal, runsOffBall, type InningsState } from "./engine";
import { formatOvers } from "./rules";
import { DISMISSAL_LABEL, type CricketBall, type CricketMatch, type Dismissal } from "./types";
import { otherSide } from "./types";

export interface CommentaryLine {
  id: string;
  /** "12.4" */
  over: string;
  /** The ball as the book has it: ".", "4", "W", "wd2". */
  notation: string;
  text: string;
  /** "54/2" after this ball. */
  score: string;
  /** Wickets and boundaries are pulled out of the feed. */
  big: boolean;
  tags: string[];
}

const nth = (n: number) => {
  const rest = n % 100;
  if (rest >= 11 && rest <= 13) return `${n}th`;
  return `${n}${["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

/** How the runs read. Kept plain, because the scorer did not record how the shot was played. */
function runWords(runs: number, boundary?: "four" | "six"): string {
  if (boundary === "six") return "clears the rope for six";
  if (boundary === "four") return "finds the boundary for four";
  if (runs === 0) return "no run";
  if (runs === 1) return "pushed for a single";
  if (runs === 2) return "worked away for two";
  if (runs === 3) return "driven for three";
  return `${runs} runs`;
}

function dismissalWords(d: Dismissal, batter: string, bowler?: string, fielder?: string): string {
  switch (d.how) {
    case "bowled":
      return `${batter} is bowled${bowler ? ` by ${bowler}` : ""}.`;
    case "lbw":
      return `${batter} is lbw${bowler ? ` to ${bowler}` : ""}.`;
    case "caught":
      if (fielder && bowler && fielder === bowler) return `${bowler} catches ${batter} off their own bowling.`;
      return `${batter} is caught${fielder ? ` by ${fielder}` : ""}${bowler ? ` off ${bowler}` : ""}.`;
    case "stumped":
      return `${batter} is stumped${fielder ? ` by ${fielder}` : ""}${bowler ? ` off ${bowler}` : ""}.`;
    case "hit_wicket":
      return `${batter} is out hit wicket${bowler ? ` to ${bowler}` : ""}.`;
    case "run_out":
      return `${batter} is run out${fielder ? `, ${fielder} to the stumps` : ""}.`;
    case "retired_out":
      return `${batter} retires out.`;
    case "obstructing":
      return `${batter} is given out obstructing the field.`;
    case "timed_out":
      return `${batter} is timed out.`;
    case "hit_twice":
      return `${batter} is out for hitting the ball twice.`;
  }
}

/**
 * The feed for one innings.
 *
 * Walking the balls a second time here, rather than having the engine carry commentary, keeps the
 * engine about numbers and this about words — and means a change of wording never risks a total.
 */
export function cricketCommentary(match: CricketMatch, innings: InningsState): CommentaryLine[] {
  const { rules } = match;
  const undone = new Set(match.events.filter((e) => e.kind === "undo").map((e) => e.targetId));
  const events = match.events
    .filter((e) => e.kind !== "undo" && !undone.has(e.id) && "innings" in e && e.innings === innings.number)
    .sort((a, b) => a.order - b.order);

  const batters = match.sides[innings.battingSide].players;
  const fielders = match.sides[otherSide(innings.battingSide)].players;
  const batterName = (id?: string) => batters.find((p) => p.id === id)?.name ?? "The batter";
  const fielderName = (id?: string) => fielders.find((p) => p.id === id)?.name;

  const lines: CommentaryLine[] = [];
  let runs = 0;
  let wickets = 0;
  let legal = 0;
  let strikerId: string | undefined;
  let nonStrikerId: string | undefined;
  let bowlerId: string | undefined;

  for (const e of events) {
    if (e.kind === "batters") {
      strikerId = e.strikerId;
      if (e.nonStrikerId) nonStrikerId = e.nonStrikerId;
      continue;
    }
    if (e.kind === "bowler") {
      bowlerId = e.bowlerId;
      const over = Math.floor(legal / rules.ballsPerOver) + 1;
      lines.push({
        id: e.id,
        over: formatOvers(legal, rules.ballsPerOver),
        notation: "",
        text: `${fielderName(e.bowlerId) ?? "A new bowler"} comes on for the ${nth(over)} over.`,
        score: `${runs}/${wickets}`,
        big: false,
        tags: ["over"],
      });
      continue;
    }
    if (e.kind === "penalty") {
      runs += e.side === innings.battingSide ? e.runs : 0;
      lines.push({
        id: e.id,
        over: formatOvers(legal, rules.ballsPerOver),
        notation: "",
        text: `${e.runs} penalty run${e.runs === 1 ? "" : "s"} to ${match.sides[e.side].name}${
          e.note ? ` — ${e.note}` : ""
        }.`,
        score: `${runs}/${wickets}`,
        big: false,
        tags: ["penalty"],
      });
      continue;
    }
    if (e.kind === "retire") {
      lines.push({
        id: e.id,
        over: formatOvers(legal, rules.ballsPerOver),
        notation: "",
        text: `${batterName(e.playerId)} retires ${e.out ? "out" : "hurt"}.`,
        score: `${runs}/${wickets}`,
        big: e.out,
        tags: ["retire"],
      });
      if (strikerId === e.playerId) strikerId = undefined;
      if (nonStrikerId === e.playerId) nonStrikerId = undefined;
      continue;
    }
    if (e.kind === "innings_end") {
      lines.push({
        id: e.id,
        over: formatOvers(legal, rules.ballsPerOver),
        notation: "",
        text:
          e.reason === "declared"
            ? `${match.sides[innings.battingSide].name} declare on ${runs}/${wickets}.`
            : e.reason === "stopped"
              ? "Play is stopped."
              : `Innings over — ${runs}/${wickets}.`,
        score: `${runs}/${wickets}`,
        big: true,
        tags: ["innings"],
      });
      continue;
    }
    if (e.kind !== "ball") continue;

    const b: CricketBall = e;
    const conceded = runsOffBall(b, rules.wideRuns, rules.noBallRuns);
    runs += conceded;
    if (isLegal(b)) legal += 1;

    const striker = batterName(strikerId);
    const bowler = fielderName(bowlerId);
    const tags: string[] = [];
    let text: string;

    if (b.extra === "wide") {
      text = `Wide${b.extraRuns > 0 ? `, and ${b.extraRuns} more run${b.extraRuns === 1 ? "" : "s"} taken` : ""} — ${
        conceded
      } to ${match.sides[innings.battingSide].name}.`;
      tags.push("extra");
    } else if (b.extra === "no_ball") {
      const off = b.batRuns + b.extraRuns;
      text = `No ball${off > 0 ? `, and ${off} run${off === 1 ? "" : "s"} off it` : ""} — ${conceded} to ${
        match.sides[innings.battingSide].name
      }.`;
      tags.push("extra");
    } else if (b.extra === "bye" || b.extra === "leg_bye") {
      const word = b.extra === "bye" ? "bye" : "leg bye";
      text = `${b.extraRuns} ${word}${b.extraRuns === 1 ? "" : "s"}.`;
      tags.push("extra");
    } else {
      text = `${striker} — ${runWords(b.batRuns, b.boundary)}.`;
      if (b.boundary) tags.push("boundary");
    }

    if (b.wicket) {
      wickets += 1;
      const outName = batterName(b.wicket.playerId ?? strikerId);
      text = `${dismissalWords(b.wicket, outName, bowler, fielderName(b.wicket.fielderId))} ${
        match.sides[innings.battingSide].name
      } are ${runs} for ${wickets}.`;
      tags.push("wicket");
      if (b.wicket.playerId === nonStrikerId) nonStrikerId = undefined;
      else strikerId = undefined;
    }

    lines.push({
      id: b.id,
      over: formatOvers(legal, rules.ballsPerOver),
      notation: ballNotation(b),
      text,
      score: `${runs}/${wickets}`,
      big: !!b.wicket || !!b.boundary,
      tags,
    });

    const completed = b.boundary ? 0 : b.batRuns + b.extraRuns;
    if (completed % 2 === 1) [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
    if (isLegal(b) && legal % rules.ballsPerOver === 0) {
      [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
      bowlerId = undefined;
    }
  }

  return lines.reverse();
}

/** Just the moments: wickets, boundaries, milestones. For a viewer catching up. */
export function cricketKeyMoments(lines: CommentaryLine[]): CommentaryLine[] {
  return lines.filter((l) => l.big).slice(0, 12);
}

/** How a dismissal reads in a compact list. */
export const shortDismissal = (d: Dismissal) => DISMISSAL_LABEL[d.how];

/** The feed for the whole match, the innings being played first. */
export function cricketMatchCommentary(match: CricketMatch, innings: InningsState[]): { innings: InningsState; lines: CommentaryLine[] }[] {
  return [...innings]
    .reverse()
    .map((i) => ({ innings: i, lines: cricketCommentary(match, i) }))
    .filter((x) => x.lines.length > 0);
}
