/**
 * Projecting a cricket match into the same relational rows as every other sport.
 *
 * Same purpose as the kabaddi, kho-kho and football projections: nothing downstream has to know
 * cricket exists. Career records, the player card, search, CSV export and the read model all consume
 * `LedgerRows`.
 *
 * Cricket is the awkward one, because a delivery has up to three people with a claim on it — the
 * batter who faced it, the bowler who sent it down, and sometimes a fielder who ended it — and a
 * `PointRow` has room for one actor. Rather than pick one and lose the rest, each ball emits one row
 * per person with a claim, distinguished by `actionKey`:
 *
 *   - `bat_*`   the striker: runs off the bat, and the ball faced
 *   - `bowl_*`  the bowler: what they conceded (in `points`), and the wicket if it was theirs
 *   - `field_*` the catcher, the thrower, the keeper
 *
 * A career reader adds up the rows whose prefix it cares about, and a reader that does not know
 * cricket sees a long list of zero-point rows and ignores them, which is the right answer for it.
 *
 * Mappings, as for the other non-rally sports:
 *   - `setsWon` is 1 for the winner, so a "sets" column reads as matches won.
 *   - `pointsFor` is runs, which is what makes net run rate work in the table.
 *   - `setIndex` carries the innings, zero-based.
 */
import { activeEvents, cricketState, isLegal, runsOffBall } from "../cricket/engine";
import { BOWLER_WICKETS, otherSide, type CricketMatch, type CricketSide } from "../cricket/types";
import type { LedgerRows, MatchRow, MatchSideRow, PlayerRow, PointRow } from "./projection";

const SIDES: CricketSide[] = ["A", "B"];

export function projectCricketMatch(match: CricketMatch): LedgerRows {
  if (match.status !== "closed") {
    throw new Error(`Only a closed match can be projected (match ${match.id} is ${match.status}).`);
  }

  const state = cricketState(match);
  const winner = state.winner;
  const per = match.rules.ballsPerOver;

  /** Runs and balls per side, added across both innings of a side. */
  const totals = (pick: (runs: number, balls: number) => number) => {
    const out: Record<CricketSide, number> = { A: 0, B: 0 };
    for (const innings of state.innings) out[innings.battingSide] += pick(innings.runs, innings.legalBalls);
    return out;
  };
  const runsBySide = totals((runs) => runs);

  const matchRow: MatchRow = {
    matchId: match.id,
    sport: "cricket",
    format: "team",
    status: match.status,
    title: match.title,
    venue: match.venue,
    organiser: match.organiser,
    tournamentId: match.tournament?.id ?? null,
    tournamentLabel: match.tournament?.label ?? null,
    tieId: null,
    // A tie is a real result in cricket and leaves no winner, exactly as a drawn football match does.
    winnerSide: winner,
    setsWonA: winner === "A" ? 1 : 0,
    setsWonB: winner === "B" ? 1 : 0,
    outcomeType: (match.outcome?.type === "no_result" || match.outcome?.type === "abandoned"
      ? "no_result"
      : null) as MatchRow["outcomeType"],
    corrected: match.events.some((e) => e.kind === "undo"),
    createdAt: match.createdAt,
    startedAt: null,
    closedAt: match.status === "closed" ? match.updatedAt : null,
  };

  const sides: MatchSideRow[] = SIDES.map((side) => ({
    matchId: match.id,
    side,
    name: match.sides[side].name,
    entryId: match.entryIds?.[side] ?? null,
    cardIds: match.sides[side].players.map((p) => p.cardId).filter((id): id is string => !!id),
    playerNames: match.sides[side].players.map((p) => p.name),
    won: winner === side,
    pointsFor: runsBySide[side],
    pointsAgainst: runsBySide[otherSide(side)],
    setsWon: winner === side ? 1 : 0,
  }));

  const points: PointRow[] = [];
  const events = activeEvents(match.events);

  for (const innings of state.innings) {
    const batters = match.sides[innings.battingSide].players;
    const fielders = match.sides[innings.bowlingSide].players;
    const card = (id?: string, from = batters) => from.find((p) => p.id === id);

    // Walking the balls again here rather than asking the engine, because the engine deliberately
    // reports a finished state and the ledger needs the running score at each ball.
    let runs = 0;
    let wickets = 0;
    let strikerId: string | undefined;
    let nonStrikerId: string | undefined;
    let bowlerId: string | undefined;
    let legal = 0;

    const add = (row: Omit<PointRow, "matchId" | "ordinal" | "scoreA" | "scoreB">) => {
      points.push({
        ...row,
        matchId: match.id,
        ordinal: points.length + 1,
        // The batting side's running total on each side of the scoreline, so a reader can follow it.
        scoreA: innings.battingSide === "A" ? runs : runsBySide.A,
        scoreB: innings.battingSide === "B" ? runs : runsBySide.B,
      });
    };

    for (const e of events) {
      if (e.innings !== innings.number) continue;

      if (e.kind === "batters") {
        strikerId = e.strikerId;
        if (e.nonStrikerId) nonStrikerId = e.nonStrikerId;
        continue;
      }
      if (e.kind === "bowler") {
        bowlerId = e.bowlerId;
        continue;
      }
      if (e.kind === "penalty") {
        if (e.side === innings.battingSide) runs += e.runs;
        continue;
      }
      if (e.kind !== "ball") continue;

      const conceded = runsOffBall(e, match.rules.wideRuns, match.rules.noBallRuns);
      runs += conceded;
      if (isLegal(e)) legal += 1;

      const striker = card(strikerId);
      const bowler = card(bowlerId, fielders);

      // The batter's claim: the runs off the bat, and the ball faced (a wide is not faced).
      if (striker && e.extra !== "wide") {
        add({
          eventId: `${e.id}-bat`,
          setIndex: innings.number - 1,
          side: innings.battingSide,
          points: e.batRuns,
          actionKey: e.boundary === "six" ? "bat_six" : e.boundary === "four" ? "bat_four" : "bat_runs",
          actionCredit: "winner",
          actorCardId: striker.cardId ?? null,
          actorName: striker.name,
          createdAt: e.at,
          createdBy: e.by,
        });
      }

      // The bowler's claim: what they were charged with, which excludes byes and leg-byes.
      if (bowler) {
        const charged = e.extra === "bye" || e.extra === "leg_bye" ? 0 : conceded;
        add({
          eventId: `${e.id}-bowl`,
          setIndex: innings.number - 1,
          side: innings.bowlingSide,
          // What this bowler was charged with, which is how a career economy is rebuilt. Byes and
          // leg-byes are nobody's and are zero here even though they are on the total.
          points: charged,
          actionKey:
            e.extra === "wide"
              ? "bowl_wide"
              : e.extra === "no_ball"
                ? "bowl_no_ball"
                : charged === 0 && isLegal(e)
                  ? "bowl_dot"
                  : "bowl_runs",
          // A wide or a no-ball is the bowler's own error; a run scored off a good ball is not.
          actionCredit: e.extra === "wide" || e.extra === "no_ball" ? "error" : "winner",
          actorCardId: bowler.cardId ?? null,
          actorName: bowler.name,
          createdAt: e.at,
          createdBy: e.by,
        });
      }

      if (e.wicket) {
        wickets += 1;
        const outId = e.wicket.playerId ?? strikerId;
        const out = card(outId);
        if (out) {
          add({
            eventId: `${e.id}-out`,
            setIndex: innings.number - 1,
            side: innings.battingSide,
            points: 0,
            actionKey: `bat_out_${e.wicket.how}`,
            actionCredit: "error",
            actorCardId: out.cardId ?? null,
            actorName: out.name,
            createdAt: e.at,
            createdBy: e.by,
          });
        }
        // Only the five dismissals the bowler takes credit for go on their record.
        if (bowler && BOWLER_WICKETS.includes(e.wicket.how)) {
          add({
            eventId: `${e.id}-wicket`,
            setIndex: innings.number - 1,
            side: innings.bowlingSide,
            points: 0,
            actionKey: "bowl_wicket",
            actionCredit: "winner",
            actorCardId: bowler.cardId ?? null,
            actorName: bowler.name,
            createdAt: e.at,
            createdBy: e.by,
          });
        }
        const fielder = card(e.wicket.fielderId, fielders);
        if (fielder) {
          add({
            eventId: `${e.id}-field`,
            setIndex: innings.number - 1,
            side: innings.bowlingSide,
            points: 0,
            actionKey:
              e.wicket.how === "caught"
                ? "field_catch"
                : e.wicket.how === "stumped"
                  ? "field_stumping"
                  : "field_run_out",
            actionCredit: "winner",
            actorCardId: fielder.cardId ?? null,
            actorName: fielder.name,
            createdAt: e.at,
            createdBy: e.by,
          });
        }
        if (outId === strikerId) strikerId = undefined;
        if (outId === nonStrikerId) nonStrikerId = undefined;
      }

      const completed = e.boundary ? 0 : e.batRuns + e.extraRuns;
      if (completed % 2 === 1) [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
      if (isLegal(e) && legal % per === 0) {
        [strikerId, nonStrikerId] = [nonStrikerId, strikerId];
        bowlerId = undefined;
      }
    }
    void wickets;
  }

  points.forEach((row, i) => {
    row.ordinal = i + 1;
  });

  const players: PlayerRow[] = SIDES.flatMap((side) =>
    match.sides[side].players
      .filter((p) => p.cardId)
      .map((p) => ({ cardId: p.cardId as string, name: p.name, matchId: match.id, side })),
  );

  return { match: matchRow, sides, points, players };
}
