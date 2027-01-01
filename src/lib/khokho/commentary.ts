/**
 * Commentary generated from the kho-kho event log.
 *
 * Kho-kho's vocabulary is its own and the crowd knows it: a pole dive, a sky dive, a Dream Run and
 * an all out are named things, not "a point to the chasers". Using the words the ground uses is most
 * of what makes a feed read as though somebody is watching rather than a machine counting.
 *
 * Regenerated from the log rather than stored, so undoing an out removes its line too and the feed
 * can never describe something that did not happen.
 */
import { formatElapsed } from "./clock";
import { otherSide, type KhoKhoState, type OutResult, type TurnState } from "./engine";
import { inningsOfTurn } from "./rules";
import { possessive } from "../text";
import type { KhoKhoMatch, KhoKhoSide } from "./types";

export interface CommentaryLine {
  id: string;
  order: number;
  text: string;
  /** A line worth highlighting: an all out, a dive, a Dream Run, the end of a turn. */
  big: boolean;
  scoreAfter: Record<KhoKhoSide, number>;
}

const pick = <T,>(options: T[], seed: string): T => {
  let hash = 0;
  for (const ch of seed) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return options[hash % options.length];
};

function playerName(match: KhoKhoMatch, side: KhoKhoSide, id?: string): string | null {
  if (!id) return null;
  return match.sides[side].players.find((p) => p.id === id)?.name ?? null;
}

/**
 * One line about one runner going out.
 *
 * The shape of the sentence depends on who the scorer named. With a chaser and a runner both named,
 * the line is about those two people — which is what a kho-kho crowd actually talks about, and what
 * makes a feed worth reading back afterwards. With nobody named it falls back to the teams, which is
 * the most that can honestly be said.
 *
 * The fallbacks are not a lesser version of the same sentence: a line that says "the runner" where a
 * name would go reads like a gap. So each case gets wording that is complete on its own terms.
 */
function describeOut(match: KhoKhoMatch, turn: TurnState, result: OutResult): { text: string; big: boolean } {
  const { out } = result;
  const chasers = match.sides[turn.chasing].name;
  const runners = match.sides[turn.defending].name;
  const chaser = playerName(match, turn.chasing, out.chaserId);
  const runner = playerName(match, turn.defending, out.runnerId);
  const who = chaser ?? `${possessive(chasers)} chaser`;
  const victim = runner ? ` ${runner}` : "";
  const seed = out.id;

  if (result.allOut) {
    return {
      text:
        chaser && runner
          ? `ALL OUT! ${chaser} gets ${runner}, the last of them, and ${chasers} have cleared the field.`
          : pick(
              [
                `ALL OUT! ${chasers} clear the field —${victim || " the last runner"} goes and the whole side is out.`,
                `ALL OUT — that is the lot. ${chasers} have put all ${match.rules.playersOnField} of ${runners} out in this turn.`,
              ],
              seed,
            ),
      big: true,
    };
  }

  if (out.how === "pole_dive") {
    return {
      text:
        chaser && runner
          ? pick(
              [`POLE DIVE! ${chaser} swings off the pole and gets ${runner}.`, `POLE DIVE — ${chaser} takes ${runner} at the post.`],
              seed,
            )
          : pick(
              [
                `POLE DIVE! ${who} swings off the pole and gets${victim || " the runner"}.`,
                `POLE DIVE from ${who} — a hand on the pole and${victim || " the runner"} is out.`,
              ],
              seed,
            ),
      big: true,
    };
  }

  if (out.how === "sky_dive") {
    return {
      text:
        chaser && runner
          ? pick(
              [`SKY DIVE! ${chaser} full-stretch in the air to touch ${runner}.`, `SKY DIVE — ${chaser} flies, and ${runner} is gone.`],
              seed,
            )
          : pick(
              [
                `SKY DIVE! ${who} full-stretch in the air to touch${victim || " the runner"}.`,
                `SKY DIVE — ${who} airborne, and${victim || " the runner"} is caught.`,
              ],
              seed,
            ),
      big: true,
    };
  }

  if (out.how === "boundary") {
    return { text: `${runner ?? "The runner"} steps outside the field and is out. Point to ${chasers}.`, big: false };
  }

  if (out.how === "self_out") {
    return { text: `${runner ?? "The runner"} gives it up and walks. ${chasers} take the point.`, big: false };
  }

  // An ordinary touch with both named is the commonest line in the feed, so it gets the most
  // variants: a feed that repeats one sentence twenty times stops being read.
  if (chaser && runner) {
    if (result.endedBatch) {
      return {
        text: pick(
          [
            `${chaser} runs ${runner} down — that batch is done, next three come on.`,
            `${chaser} gets ${runner}, the last of batch ${result.batch}. New batch in.`,
          ],
          seed,
        ),
        big: false,
      };
    }
    return {
      text: pick(
        [
          `${chaser} runs ${runner} down.`,
          `Touch! ${chaser} gets ${runner}.`,
          `${runner} is caught by ${chaser}.`,
          `${chaser} chases ${runner} onto the pole and gets the touch.`,
        ],
        seed,
      ),
      big: false,
    };
  }

  if (result.endedBatch) {
    return {
      text: pick(
        [
          `${who} gets${victim || " the last of the batch"} — that batch is done, next three come on.`,
          // Written without the runner's name rather than around a gap where it would have gone: the
          // earlier version spliced a clause in mid-sentence and read as a broken line without it.
          `Batch ${result.batch} is out, taken by ${who}. Next three come on.`,
        ],
        seed,
      ),
      big: false,
    };
  }

  return {
    text: pick(
      [
        `${who} runs${victim || " the runner"} down.`,
        // No trailing "for <team>": with an unnamed chaser the team is already the subject, and
        // naming it twice in one short line reads like a template rather than a person talking.
        `Touch! ${who} gets${victim || " one"}.`,
        `${who} brings${victim || " a runner"} down.`,
      ],
      seed,
    ),
    big: false,
  };
}

/**
 * The feed for a match.
 *
 * Turn boundaries are in the feed as lines of their own, because a kho-kho score is unreadable
 * without them: the same side scoring twenty points means nothing until you know it was all in one
 * turn, and a reader scrolling back needs to see where the sides swapped.
 */
export function buildKhoKhoCommentary(match: KhoKhoMatch, state: KhoKhoState): CommentaryLine[] {
  const lines: CommentaryLine[] = [];

  for (const turn of state.turns) {
    const played = turn.outs.length > 0 || turn.dreamRunPoints > 0 || turn.turn <= match.turn;
    if (!played) continue;

    const minOrder = turn.outs[0]?.out.order ?? turn.turn;
    lines.push({
      id: `${match.id}-turn-${turn.turn}`,
      order: minOrder - 0.5,
      text: `Turn ${turn.turn} (innings ${inningsOfTurn(turn.turn)}): ${match.sides[turn.chasing].name} chasing, ${match.sides[turn.defending].name} defending.`,
      big: true,
      scoreAfter: turn.outs[0]?.scoreAfter ?? state.score,
    });

    for (const result of turn.outs) {
      const { text, big } = describeOut(match, turn, result);
      lines.push({ id: result.out.id, order: result.out.order, text, big, scoreAfter: result.scoreAfter });
    }

    for (const result of turn.dreamRuns) {
      const { event } = result;
      const named = (event.runnerIds ?? [])
        .map((id) => playerName(match, turn.defending, id))
        .filter((n): n is string => !!n);
      const survived = event.survivedMs ? ` after ${formatElapsed(event.survivedMs)} on the field` : "";
      lines.push({
        id: event.id,
        order: event.order,
        text: `DREAM RUN! ${named.length > 0 ? named.join(" and ") : `${possessive(match.sides[turn.defending].name)} batch ${event.batch}`} survive${survived} — ${event.points} point${event.points === 1 ? "" : "s"} to ${match.sides[turn.defending].name}.`,
        big: true,
        scoreAfter: result.scoreAfter,
      });
    }

    if (turn.declared) {
      lines.push({
        id: `${match.id}-declared-${turn.turn}`,
        order: (turn.outs.at(-1)?.out.order ?? turn.turn) + 0.5,
        text: `${match.sides[turn.chasing].name} declare, ending the turn early with ${turn.chasePoints} from it.`,
        big: true,
        scoreAfter: state.score,
      });
    }
  }

  // Technical points, which sit outside play but still move the score.
  for (const event of match.events) {
    if (event.kind !== "technical" || event.undoneAt || event.deletedAt) continue;
    lines.push({
      id: event.id,
      order: event.order,
      text: `${event.points} point${event.points === 1 ? "" : "s"} to ${match.sides[event.side].name}: ${event.reason}.`,
      big: false,
      scoreAfter: state.score,
    });
  }

  if (match.status === "closed") {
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
  } else if (state.needsExtraInnings) {
    lines.push({
      id: `${match.id}-level`,
      order: Number.MAX_SAFE_INTEGER - 1,
      text: `Level at ${state.score.A}–${state.score.B} with every turn played — an extra innings is needed.`,
      big: true,
      scoreAfter: state.score,
    });
  }

  // Newest first, the way a live feed reads.
  return lines.sort((a, b) => b.order - a.order);
}
