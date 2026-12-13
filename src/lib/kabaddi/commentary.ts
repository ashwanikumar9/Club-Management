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

function describe(match: KabaddiMatch, result: RaidResult): { text: string; big: boolean } {
  const { raid } = result;
  const attacking = match.sides[raid.side].name;
  const defending = match.sides[otherSide(raid.side)].name;
  const raider = raiderName(match, result);
  const tackler = tacklerName(match, result);
  const who = raider ?? `${possessive(attacking)} raider`;
  const seed = raid.id;

  if (result.allOut) {
    const scorer = match.sides[result.allOut].name;
    return {
      text: pick(
        [
          `ALL OUT! ${scorer} clear the mat and take ${match.rules.allOutPoints} extra points.`,
          `Lona! ${scorer} wipe out ${match.sides[otherSide(result.allOut)].name} — all seven return.`,
        ],
        seed,
      ),
      big: true,
    };
  }

  if (result.superTackle) {
    // With a named tackler the line is about them: a super tackle is the defender's moment, and
    // attributing it to the side rather than the player is the thing a crowd would never do.
    return {
      text: tackler
        ? pick(
            [
              `SUPER TACKLE! ${tackler} brings ${who} down with only ${result.defendersAtStart} on the mat — ${match.rules.superTacklePoints} points.`,
              `${tackler} with a super tackle on ${who}! ${result.defendersAtStart} defenders left and ${defending} take ${match.rules.superTacklePoints}.`,
            ],
            seed,
          )
        : pick(
            [
              `SUPER TACKLE! Only ${result.defendersAtStart} on the mat and ${defending} still bring ${who} down — ${match.rules.superTacklePoints} points.`,
              `Brilliant from ${defending}: a super tackle with ${result.defendersAtStart} defenders left.`,
            ],
            seed,
          ),
      big: true,
    };
  }

  if (result.superRaid) {
    const bonus = raid.bonus ? " plus the bonus" : "";
    return {
      text: pick(
        [
          `SUPER RAID! ${who} takes ${raid.touches} defenders${bonus} and gets back.`,
          `${who} rips through ${defending} — ${raid.touches} out${bonus}.`,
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
          ? `Do-or-die, and ${tackler} shuts ${who} down. Point to ${defending}.`
          : `Do-or-die and ${who} comes up empty. Point to ${defending}.`,
        big: true,
      };
    }
    return {
      text: tackler
        ? pick([`${tackler} holds ${who} — tackled, one point.`, `Caught! ${tackler} stops ${who} in his tracks.`], seed)
        : pick([`${defending} hold ${who} — tackled, one point.`, `Caught! ${who} is stopped by ${defending}.`], seed),
      big: false,
    };
  }

  if (raid.touches > 0 && raid.raiderOut) {
    return {
      text: tackler
        ? `${who} touches ${raid.touches}, but ${tackler} catches him on the way back. A point each way.`
        : `${who} touches ${raid.touches}, but is caught on the way back. A point each way.`,
      big: false,
    };
  }

  if (raid.touches > 0) {
    const bonus = raid.bonus ? ` and the bonus` : "";
    return {
      text: pick(
        [
          `${who} takes ${raid.touches}${bonus} and is home safe.`,
          `${raid.touches} down for ${attacking}${bonus} — ${who} gets back.`,
        ],
        seed,
      ),
      big: false,
    };
  }

  if (raid.bonus) {
    return { text: `${who} goes for the bonus and takes it. One point ${attacking}.`, big: false };
  }

  if (result.doOrDie) {
    return { text: `Do-or-die survived — ${who} returns without a point, but stays on.`, big: true };
  }

  return {
    text: pick([`Empty raid from ${who}.`, `${who} comes back with nothing.`], seed),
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
