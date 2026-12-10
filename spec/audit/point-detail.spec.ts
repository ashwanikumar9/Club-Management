/**
 * Requirement B8: does the point log carry enough detail for the metrics worth deriving later?
 *
 * This is an audit expressed as tests rather than a document, because a document goes stale and a
 * test fails when the log loses a field. It matters now and not later: the event log is append-only
 * and recomputed, so detail not captured at the time cannot be added retroactively. Once a season of
 * matches exists, whatever is missing here is missing permanently.
 *
 * Each test states a metric someone will eventually want, and checks whether today's log supports it.
 */
import { describe, expect, it } from "vitest";
import { activeEvents, computeState, matchState } from "../../src/lib/rally/engine";
import { projectMatch } from "../../src/lib/ledger/projection";
import { addPoint, setLatestPointDetail } from "../../src/lib/rally/mutations";
import { closedMatch, liveMatch, ORGANISER, score } from "../fixtures";

describe("supported today", () => {
  it("rally outcome per point: who won it, in order", () => {
    const { points } = projectMatch(closedMatch());
    expect(points[0]).toMatchObject({ side: "A", ordinal: 1 });
    expect(points.every((p) => p.side === "A" || p.side === "B")).toBe(true);
  });

  it("running score at every point, so comebacks and streaks are derivable", () => {
    const { points } = projectMatch(closedMatch());
    expect(points[10]).toMatchObject({ scoreA: 11, scoreB: 0 });
  });

  it("set boundaries, so per-game patterns are derivable", () => {
    const { points } = projectMatch(closedMatch());
    expect(new Set(points.map((p) => p.setIndex))).toEqual(new Set([0, 1]));
  });

  it("wall-clock time per point, so rally pace and match duration are derivable", () => {
    const { points } = projectMatch(closedMatch());
    expect(Date.parse(points[0].createdAt)).not.toBeNaN();
  });

  it("who scored it, when the scorer tapped a shot type", () => {
    let match = liveMatch();
    const { match: withPoint, event } = addPoint(match, "A", ORGANISER);
    match = setLatestPointDetail(withPoint, ORGANISER, event.id, {
      actionKey: match.actions.find((a) => a.credit === "winner")!.key,
      actorId: match.sides.A.players[0].id,
    });
    const scored = activeEvents(match.events)[0];
    expect(scored.action?.key).toBeTruthy();
    expect(scored.actorId).toBe(match.sides.A.players[0].id);
  });

  it("which scorer recorded each point, for auditing a disputed result", () => {
    const { points } = projectMatch(closedMatch());
    expect(points[0].createdBy).toBe(ORGANISER);
  });

  it("the serving side, derivable from the toss plus the log rather than stored per point", () => {
    const match = score(liveMatch(), "A", 3);
    expect(matchState(match).server).toBeTruthy();
  });
});

describe("not captured, and what it costs", () => {
  it("rally length in shots is not recorded, so shot-count analysis is impossible later", () => {
    const { points } = projectMatch(closedMatch());
    expect(points[0]).not.toHaveProperty("rallyShots");
    // Cost: moderate. It would need the scorer to tap per shot, which no grassroots scorer will do.
    // Verdict: accept the gap. It is not worth the scoring friction.
  });

  it("court position is not recorded, so no spatial analysis is possible", () => {
    const { points } = projectMatch(closedMatch());
    expect(points[0]).not.toHaveProperty("position");
    // Cost: high value in elite analysis, impossible without video or a tagging UI. Verdict: accept.
  });

  it("rally duration is only inferable from the gap between timestamps", () => {
    let match = liveMatch();
    match = score(match, "A", 2);
    const events = activeEvents(match.events);
    const gap = Date.parse(events[1].createdAt) - Date.parse(events[0].createdAt);
    expect(Number.isFinite(gap)).toBe(true);
    // The gap includes whatever the scorer was doing between taps, so it is a weak proxy. Good
    // enough for match duration, not for rally duration. Verdict: accept, and never publish it as
    // rally length.
  });

  it("the shot type is optional, so coverage will be partial across a season", () => {
    const { points } = projectMatch(closedMatch());
    expect(points.every((p) => p.actionKey === null)).toBe(true);
    // This is the one that matters. "Winning shots" on a player card is only as good as how often
    // scorers tapped a shot type, and at a busy event they will not. Any derived metric must report
    // its coverage rather than implying the sample is complete.
  });
});

describe("the log replays to the same state, which is what makes re-projection safe", () => {
  it("computeState over the raw events matches the stored match state", () => {
    const match = closedMatch();
    const replayed = computeState(activeEvents(match.events), match.rules);
    expect(replayed.sets).toEqual(matchState(match).sets);
  });
});
