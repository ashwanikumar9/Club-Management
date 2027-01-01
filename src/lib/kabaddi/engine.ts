/**
 * Replays the raid log into a score, a count of who is standing, and what the next raid is.
 *
 * Everything is derived, nothing is stored: the same append-only, recompute-from-the-log design the
 * rally engine uses. It matters more here, because kabaddi state is tangled — a touch point revives
 * a player, a revival changes how many defenders are on the mat, and that changes whether the next
 * tackle is a super tackle and whether a bonus is even available. Storing any of that would mean
 * keeping half a dozen counters in step through undo and post-close edits. Recomputing cannot drift.
 */
import type { KabaddiEvent, KabaddiMatch, KabaddiRules, KabaddiSide, Raid } from "./types";

export const otherSide = (side: KabaddiSide): KabaddiSide => (side === "A" ? "B" : "A");

export interface RaidResult {
  raid: Raid;
  /** Points this raid gave each side. */
  points: Record<KabaddiSide, number>;
  /** True when the defending side's tackle counted as a super tackle. */
  superTackle: boolean;
  /** True when the raider took three or more touch points. */
  superRaid: boolean;
  /** True when this raid emptied the opposing mat. */
  allOut: KabaddiSide | null;
  /** True when this raid was a do-or-die raid. */
  doOrDie: boolean;
  /** Defenders on the mat when the raid began. */
  defendersAtStart: number;
  scoreAfter: Record<KabaddiSide, number>;
}

export interface KabaddiState {
  score: Record<KabaddiSide, number>;
  /** Players out, so on-mat count is playersPerSide minus this. */
  out: Record<KabaddiSide, number>;
  onMat: Record<KabaddiSide, number>;
  /** Consecutive empty raids by each side, which drives do-or-die. */
  emptyRaids: Record<KabaddiSide, number>;
  /** The side due to raid next, or null before the toss. */
  nextRaider: KabaddiSide | null;
  /** Whether the next raid is do-or-die. */
  nextIsDoOrDie: boolean;
  allOuts: Record<KabaddiSide, number>;
  raids: RaidResult[];
  /** Leader, or null when level. */
  leader: KabaddiSide | null;
  /** Winner once the match is closed; null for a tie. */
  winner: KabaddiSide | null;
}

/** Events that still count: not undone during play, not deleted after close. */
export function activeEvents(events: KabaddiEvent[]): KabaddiEvent[] {
  return events.filter((e) => !e.undoneAt && !e.deletedAt).sort((a, b) => a.order - b.order);
}

/**
 * Whether a raid scored nothing for either side.
 *
 * An empty raid is the trigger for do-or-die, so what counts as "empty" decides when the pressure
 * comes on. A raid where the raider is tackled is not empty: the defending side scored.
 */
export const isEmptyRaid = (raid: Raid): boolean => raid.touches === 0 && !raid.bonus && !raid.raiderOut;

export function computeKabaddiState(
  events: KabaddiEvent[],
  rules: KabaddiRules,
  firstRaider?: KabaddiSide,
): KabaddiState {
  const score: Record<KabaddiSide, number> = { A: 0, B: 0 };
  const out: Record<KabaddiSide, number> = { A: 0, B: 0 };
  const emptyRaids: Record<KabaddiSide, number> = { A: 0, B: 0 };
  const allOuts: Record<KabaddiSide, number> = { A: 0, B: 0 };
  const raids: RaidResult[] = [];

  let lastRaider: KabaddiSide | null = null;

  for (const event of activeEvents(events)) {
    if (event.kind === "technical") {
      // A technical point is awarded outright and revives nobody, like a bonus.
      score[event.side] += event.points;
      continue;
    }

    const doOrDie = emptyRaids[event.side] >= rules.doOrDieAfter;
    // The third raid has to score. Coming back safe with nothing is not surviving it: the raider is out and
    // the defence takes a point and a revival, exactly as if they had been caught.
    const raid: Raid = doOrDie && isEmptyRaid(event) ? { ...event, raiderOut: true, declaredOut: true } : event;
    const defending = otherSide(raid.side);
    const defendersAtStart = rules.playersPerSide - out[defending];

    const gained: Record<KabaddiSide, number> = { A: 0, B: 0 };

    // Touch points: one per defender put out. These revive the raiding side, one per point.
    if (raid.touches > 0) {
      gained[raid.side] += raid.touches;
      out[defending] = Math.min(rules.playersPerSide, out[defending] + raid.touches);
      out[raid.side] = Math.max(0, out[raid.side] - raid.touches);
    }

    // The bonus is a point and nothing else: it revives nobody. Getting this wrong would quietly
    // refill a side that never earned it back.
    if (raid.bonus) gained[raid.side] += 1;

    let superTackle = false;
    if (raid.raiderOut) {
      // Nobody made a tackle on a raider who is merely declared out, so it is never a super tackle.
      superTackle = !raid.declaredOut && defendersAtStart <= rules.superTackleAt && defendersAtStart > 0;
      const points = superTackle ? rules.superTacklePoints : 1;
      gained[defending] += points;
      out[raid.side] = Math.min(rules.playersPerSide, out[raid.side] + 1);
      const revives = superTackle ? rules.superTackleRevives : 1;
      out[defending] = Math.max(0, out[defending] - revives);
    }

    score.A += gained.A;
    score.B += gained.B;

    // An all out is checked after the raid has been applied, because the raid is what causes it.
    let allOut: KabaddiSide | null = null;
    for (const side of ["A", "B"] as KabaddiSide[]) {
      if (out[side] >= rules.playersPerSide) {
        const scorer = otherSide(side);
        score[scorer] += rules.allOutPoints;
        gained[scorer] += rules.allOutPoints;
        allOuts[scorer] += 1;
        // Everyone comes back. An all out resets the mat rather than ending anything.
        out[side] = 0;
        allOut = scorer;
      }
    }

    if (isEmptyRaid(raid)) emptyRaids[raid.side] += 1;
    else emptyRaids[raid.side] = 0;

    lastRaider = raid.side;
    raids.push({
      raid,
      points: gained,
      superTackle,
      superRaid: raid.touches >= rules.superRaidTouches,
      allOut,
      doOrDie,
      defendersAtStart,
      scoreAfter: { ...score },
    });
  }

  const nextRaider = lastRaider ? otherSide(lastRaider) : (firstRaider ?? null);

  return {
    score,
    out,
    onMat: { A: rules.playersPerSide - out.A, B: rules.playersPerSide - out.B },
    emptyRaids,
    nextRaider,
    nextIsDoOrDie: nextRaider ? emptyRaids[nextRaider] >= rules.doOrDieAfter : false,
    allOuts,
    raids,
    leader: score.A === score.B ? null : score.A > score.B ? "A" : "B",
    winner: null,
  };
}

export function kabaddiState(match: KabaddiMatch): KabaddiState {
  const state = computeKabaddiState(match.events, match.rules, match.firstRaider);
  if (match.status !== "closed") return state;
  if (match.outcome?.type === "no_result") return { ...state, winner: null };
  if (match.outcome?.winner) return { ...state, winner: match.outcome.winner };
  return { ...state, winner: state.leader };
}

/** Whether a bonus point is available to the side about to raid. */
export function bonusAvailable(state: KabaddiState, rules: KabaddiRules, raidingSide: KabaddiSide): boolean {
  if (!rules.bonusEnabled) return false;
  return state.onMat[otherSide(raidingSide)] >= rules.bonusMinDefenders;
}
