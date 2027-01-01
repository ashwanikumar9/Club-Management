/**
 * Commentary generated from the football event log.
 *
 * Football's feed is mostly not about goals, because there are so few of them: it is the minute, the
 * scorer, who set it up, the booking, the substitution. So this names players wherever the scorer
 * named them — the same rule as the other sports — and every line carries the minute, because a
 * football event without a minute is half a fact.
 *
 * Regenerated from the log rather than stored, so undoing a goal removes its line too and the feed
 * can never describe something that did not happen.
 */
import { otherSide, type FootballState, type GoalResult } from "./engine";
import { footballFullTime } from "./result";
import { matchMinute, periodLabel, periodKind } from "./rules";
import type { ActionKind, FootballMatch, FootballSide } from "./types";

export interface CommentaryLine {
  id: string;
  order: number;
  text: string;
  /** A line worth highlighting: a goal, a red card, the end of a period, the result. */
  big: boolean;
  scoreAfter: Record<FootballSide, number>;
}

const pick = <T,>(options: T[], seed: string): T => {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return options[hash % options.length];
};

function playerName(match: FootballMatch, side: FootballSide, id?: string): string | null {
  if (!id) return null;
  return match.sides[side].players.find((p) => p.id === id)?.name ?? null;
}

/** The minute, as a feed writes it: 23', 45+2'. */
const minute = (match: FootballMatch, period: number, atMs?: number): string =>
  `${matchMinute(match.rules, period, atMs ?? 0)}'`;

function describeGoal(match: FootballMatch, result: GoalResult): { text: string; big: boolean } {
  const { goal } = result;
  const scoring = match.sides[goal.side].name;
  const seed = goal.id;
  const at = minute(match, goal.period, goal.atMs);

  if (goal.how === "own_goal") {
    // The scorer is on the other side, which is the one case where `side` and the player's team come
    // apart. Named carefully: an own goal on a player's card is a fact, not an insult to dress up.
    const scorer = playerName(match, otherSide(goal.side), goal.scorerId);
    return {
      text: scorer
        ? `${at} OWN GOAL. ${scorer} turns it into their own net, and it counts for ${scoring}.`
        : `${at} OWN GOAL, and it counts for ${scoring}.`,
      big: true,
    };
  }

  const scorer = playerName(match, goal.side, goal.scorerId);
  const assist = playerName(match, goal.side, goal.assistId);

  if (goal.how === "penalty") {
    return {
      text: scorer ? `${at} GOAL! ${scorer} scores from the spot.` : `${at} GOAL! ${scoring} score from the penalty spot.`,
      big: true,
    };
  }

  if (scorer && assist) {
    return {
      text: pick(
        [
          `${at} GOAL! ${scorer} finishes, ${assist} with the assist.`,
          `${at} GOAL for ${scoring} — ${assist} sets it up and ${scorer} puts it away.`,
        ],
        seed,
      ),
      big: true,
    };
  }

  if (scorer) {
    const how = goal.how === "header" ? " with a header" : goal.how === "free_kick" ? " from the free kick" : "";
    return { text: `${at} GOAL! ${scorer} scores${how} for ${scoring}.`, big: true };
  }

  return { text: `${at} GOAL for ${scoring}.`, big: true };
}

/** One line for a player action. */
function describeAction(how: ActionKind, subject: string, at: string): string {
  switch (how) {
    case "shot_on":
      return `${at} ${subject} tests the keeper.`;
    case "shot_off":
      return `${at} ${subject} shoots wide.`;
    case "save":
      return `${at} Saved by ${subject}.`;
    case "dribble":
      return `${at} ${subject} goes past a defender.`;
    case "key_pass":
      return `${at} ${subject} carves one open — a chance from it.`;
    case "foul":
      return `${at} Foul by ${subject}.`;
    case "corner":
      return `${at} Corner won by ${subject}.`;
    case "offside":
      return `${at} ${subject} is caught offside.`;
  }
}

/**
 * The feed.
 *
 * Period boundaries are lines of their own, because a football score is read against the clock: half
 * time at 1–0 and half time at 0–0 are different matches, and a reader scrolling back needs to see
 * where each half ended.
 */
export function buildFootballCommentary(match: FootballMatch, state: FootballState): CommentaryLine[] {
  const lines: CommentaryLine[] = [];
  const goalById = new Map(state.goals.map((g) => [g.goal.id, g]));
  // The score at the time of a non-goal event is the score after the last goal before it.
  let running: Record<FootballSide, number> = { A: 0, B: 0 };
  // Yellows counted as the walk goes, not read from the final state. Reading the final state inside
  // a chronological walk announced the FIRST booking as the sending-off, because by the end of the
  // match the player is indeed off — the feed has to say when it happened, not whether it did.
  const yellowsSoFar = new Map<string, number>();
  const alreadyOff = new Set<string>();

  for (const event of match.events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order)) {
    if (event.kind === "goal") {
      const result = goalById.get(event.id);
      if (!result) continue;
      running = result.scoreAfter;
      const { text, big } = describeGoal(match, result);
      lines.push({ id: event.id, order: event.order, text, big, scoreAfter: running });
      continue;
    }

    if (event.kind === "card") {
      const who = playerName(match, event.side, event.playerId) ?? match.sides[event.side].name;
      const at = minute(match, event.period, event.atMs);
      const reason = event.reason ? ` (${event.reason})` : "";
      let off = false;
      if (event.playerId && event.colour === "yellow") {
        const n = (yellowsSoFar.get(event.playerId) ?? 0) + 1;
        yellowsSoFar.set(event.playerId, n);
        off = n >= Math.max(1, match.rules.yellowsForRed) && !alreadyOff.has(event.playerId);
        if (off) alreadyOff.add(event.playerId);
      } else if (event.playerId) {
        alreadyOff.add(event.playerId);
      }

      let text: string;
      if (event.colour === "red") {
        text = `${at} RED CARD. ${who} is sent off${reason}.`;
      } else if (off) {
        // The sending-off nobody recorded: a second booking, and the engine works out the rest.
        text = `${at} Second yellow, and that is a sending-off. ${who} goes${reason}.`;
      } else {
        text = `${at} Yellow card for ${who}${reason}.`;
      }
      lines.push({ id: event.id, order: event.order, text, big: event.colour === "red" || off, scoreAfter: running });
      continue;
    }

    if (event.kind === "substitution") {
      const on = playerName(match, event.side, event.onId);
      const offPlayer = playerName(match, event.side, event.offId);
      const at = minute(match, event.period, event.atMs);
      const team = match.sides[event.side].name;
      const text =
        on && offPlayer
          ? `${at} Substitution for ${team}: ${on} on, ${offPlayer} off.`
          : on
            ? `${at} ${on} comes on for ${team}.`
            : offPlayer
              ? `${at} ${offPlayer} comes off for ${team}.`
              : `${at} Substitution for ${team}.`;
      lines.push({ id: event.id, order: event.order, text, big: false, scoreAfter: running });
      continue;
    }

    if (event.kind === "action") {
      const who = playerName(match, event.side, event.playerId);
      const at = minute(match, event.period, event.atMs);
      const team = match.sides[event.side].name;
      const subject = who ?? team;
      const text = describeAction(event.how, subject, at);
      // Only the notable ones are highlighted: a feed where every throw-in is bold is a feed nobody
      // scans. A save and a missed big chance are what people scroll back for.
      lines.push({ id: event.id, order: event.order, text, big: false, scoreAfter: running });
      continue;
    }

    const who = playerName(match, event.side, event.playerId);
    const team = match.sides[event.side].name;
    const taker = who ?? team;
    lines.push({
      id: event.id,
      order: event.order,
      text: event.scored
        ? `Penalty scored by ${taker}. ${state.sides.A.shootoutScore}–${state.sides.B.shootoutScore} in the shootout.`
        : `Penalty missed by ${taker}.`,
      big: false,
      scoreAfter: running,
    });
  }

  // Period boundaries, inserted between the events of each period.
  const periodsSeen = [...new Set(match.events.filter((e) => e.kind !== "shootout").map((e) => e.period))];
  for (const period of periodsSeen) {
    if (period <= 1) continue;
    const firstOfPeriod = match.events
      .filter((e) => e.kind !== "shootout" && e.period === period)
      .sort((a, b) => a.order - b.order)[0];
    if (!firstOfPeriod) continue;
    lines.push({
      id: `${match.id}-period-${period}`,
      order: firstOfPeriod.order - 0.5,
      text: `${periodLabel(match.rules, period)} under way.`,
      big: true,
      scoreAfter: running,
    });
  }

  if (periodKind(match.rules, match.period) === "shootout" && match.status !== "closed") {
    // Placed immediately before the first kick so a newest-first feed shows the kicks above the
    // announcement rather than burying them under it.
    const firstKick = match.events
      .filter((e) => e.kind === "shootout" && !e.undoneAt && !e.deletedAt)
      .sort((a, b) => a.order - b.order)[0];
    lines.push({
      id: `${match.id}-shootout`,
      order: firstKick ? firstKick.order - 0.5 : Number.MAX_SAFE_INTEGER - 2,
      text: `Level at ${state.score.A}–${state.score.B}. It goes to penalties.`,
      big: true,
      scoreAfter: state.score,
    });
  }

  if (match.status === "closed") {
    lines.push({
      id: `${match.id}-result`,
      order: Number.MAX_SAFE_INTEGER,
      text: footballFullTime(match, state),
      big: true,
      scoreAfter: state.score,
    });
  }

  // Newest first, the way a live feed reads.
  return lines.sort((a, b) => b.order - a.order);
}
