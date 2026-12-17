/**
 * Commentary generated from the raid log.
 *
 * Kabaddi commentary has its own vocabulary and a crowd that knows it — a super tackle and an all
 * out are named events, not "two points to the defence". Using the right words is most of what
 * makes a feed read as though someone is watching rather than a machine counting.
 *
 * Regenerated from the log rather than stored, so undoing a raid removes its line too and the feed
 * can never describe something that did not happen.
 */
import { otherSide, type KabaddiState, type RaidResult } from "./engine";
import { possessive } from "../text";
import type { KabaddiMatch, KabaddiSide } from "./types";

export interface CommentaryLine {
  id: string;
  /** Index in the raid order, for stable keys. */
  order: number;
  text: string;
  /** A line worth highlighting: all out, super tackle, super raid, do-or-die. */
  big: boolean;
  scoreAfter: Record<KabaddiSide, number>;
}

const pick = <T,>(options: T[], seed: string): T => {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return options[hash % options.length];
};

function raiderName(match: KabaddiMatch, result: RaidResult): string | null {
  const { raid } = result;
  return match.sides[raid.side].players.find((p) => p.id === raid.raiderId)?.name ?? null;
}

/**
 * The defender credited with the tackle, when the scorer named one.
 *
 * Only the first name counts, matching how the points are credited in stats.ts: the rest are
 * assists. Commentary that named every defender on a joint tackle would read as though each of them
 * made it, and would disagree with the stat line underneath it.
 */
function tacklerName(match: KabaddiMatch, result: RaidResult): string | null {
  const { raid } = result;
  const credited = raid.tacklerIds?.[0];
  if (!credited) return null;
  return match.sides[otherSide(raid.side)].players.find((p) => p.id === credited)?.name ?? null;
}

/**
 * How many points a raid produced, and for whom, in words rather than a signed number.
 *
 * A feed that says "+2" has already chosen a side to count from. Spelling out "2 raid points to
 * Patna" costs a few characters and reads the same to everyone watching, which is the point.
 */
function award(match: KabaddiMatch, result: RaidResult): string {
  const { raid } = result;
  const raiding = raid.side;
  const defending = otherSide(raiding);
  const gained = result.points[raiding];
  const conceded = result.points[defending];
  const parts: string[] = [];

  if (gained > 0) {
    const what =
      raid.touches > 0 && raid.bonus
        ? "touch and bonus points"
        : raid.bonus && raid.touches === 0
          ? "bonus point"
          : gained === 1
            ? "raid point"
            : "raid points";
    parts.push(`${gained} ${what} to ${match.sides[raiding].name}`);
  }
  if (conceded > 0) {
    const what = result.superTackle ? "points for the super tackle" : conceded === 1 ? "tackle point" : "tackle points";
    parts.push(`${conceded} ${what} to ${match.sides[defending].name}`);
  }
  return parts.join(", ");
}

function describe(match: KabaddiMatch, result: RaidResult): { text: string; big: boolean } {
  const { raid } = result;
  const attacking = match.sides[raid.side].name;
  const defending = match.sides[otherSide(raid.side)].name;
  const raider = raiderName(match, result);
  const tackler = tacklerName(match, result);
  const who = raider ?? `${possessive(attacking)} raider`;
  const seed = raid.id;
  const points = award(match, result);

  if (result.allOut) {
    const scorer = match.sides[result.allOut].name;
    const emptied = match.sides[otherSide(result.allOut)].name;
    return {
      text: pick(
        [
          `ALL OUT! ${scorer} clear the mat — ${match.rules.allOutPoints} all-out points to ${scorer}, and ${emptied} all return.`,
          `Lona! The mat is empty. ${match.rules.allOutPoints} points to ${scorer}, and every ${emptied} player comes back on.`,
        ],
        seed,
      ),
      big: true,
    };
  }

  if (result.superTackle) {
    return {
      text: tackler
        ? pick(
            [
              `SUPER TACKLE! ${tackler} brings ${who} down with only ${result.defendersAtStart} defenders on the mat — ${points}.`,
              `${tackler} times it perfectly on ${who}, with ${result.defendersAtStart} left in defence. ${points}.`,
            ],
            seed,
          )
        : pick(
            [
              `SUPER TACKLE! Only ${result.defendersAtStart} defenders left and ${defending} still get him — ${points}.`,
              `A super tackle with ${result.defendersAtStart} on the mat. ${points}.`,
            ],
            seed,
          ),
      big: true,
    };
  }

  if (result.superRaid) {
    const bonus = raid.bonus ? ", and the bonus on top" : "";
    return {
      text: pick(
        [
          `SUPER RAID! ${who} takes ${raid.touches} defenders${bonus} and gets back safely — ${points}.`,
          `${who} goes right through the ${defending} defence: ${raid.touches} touched${bonus}. ${points}.`,
        ],
        seed,
      ),
      big: true,
    };
  }

  if (raid.raiderOut && raid.touches === 0 && !raid.bonus) {
    if (result.doOrDie) {
      return {
        text: tackler
          ? `Do-or-die, and ${tackler} shuts the door on ${who}. ${points}.`
          : `Do-or-die, and ${who} finds no way through. ${points}.`,
        big: true,
      };
    }
    return {
      text: tackler
        ? pick(
            [`${tackler} gets hold of ${who} and holds on — ${points}.`, `Caught. ${tackler} stops ${who}: ${points}.`],
            seed,
          )
        : pick([`The ${defending} defence holds ${who} — ${points}.`, `${who} is caught. ${points}.`], seed),
      big: false,
    };
  }

  if (raid.touches > 0 && raid.raiderOut) {
    const caught = tackler ? `${tackler} catches him` : `the ${defending} defence catches him`;
    return {
      text: `${who} gets ${raid.touches === 1 ? "a touch" : `${raid.touches} touches`}, but ${caught} on the way back — ${points}.`,
      big: false,
    };
  }

  if (raid.touches > 0) {
    const bonus = raid.bonus ? " and the bonus" : "";
    return {
      text: pick(
        [
          `${who} gets ${raid.touches === 1 ? "a touch" : `${raid.touches} touches`}${bonus} and gets home — ${points}.`,
          `${raid.touches === 1 ? "One touch" : `${raid.touches} touches`}${bonus} for ${who}, back safely. ${points}.`,
        ],
        seed,
      ),
      big: false,
    };
  }

  if (raid.bonus) {
    return { text: `${who} goes for the bonus line and takes it — ${points}.`, big: false };
  }

  if (result.doOrDie) {
    return { text: `${who} survives the do-or-die raid, but comes back with nothing. No points.`, big: true };
  }

  return {
    text: pick([`Empty raid from ${who}. No points.`, `${who} comes back with nothing on that one.`], seed),
    big: false,
  };
}

export function buildKabaddiCommentary(match: KabaddiMatch, state: KabaddiState): CommentaryLine[] {
  const lines: CommentaryLine[] = state.raids.map((result) => {
    const { text, big } = describe(match, result);
    return { id: result.raid.id, order: result.raid.order, text, big, scoreAfter: result.scoreAfter };
  });

  if (state.raids.length > 0 && match.status === "closed") {
    const winner = state.winner;
    lines.push({
      id: `${match.id}-result`,
      order: Number.MAX_SAFE_INTEGER,
      text: winner
        ? `Full time. ${match.sides[winner].name} win ${state.score[winner]}–${state.score[otherSide(winner)]}.`
        : `Full time. Level at ${state.score.A}–${state.score.B}.`,
      big: true,
      scoreAfter: state.score,
    });
  }

  // Newest first, the way a live feed reads.
  return lines.reverse();
}
