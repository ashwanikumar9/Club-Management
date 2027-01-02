"use client";

/**
 * The compact card for the team sports — kabaddi, kho-kho, football.
 *
 * The rally ScoreCard is built around sets, which none of these have, so rather than bend it out
 * of shape they share this one. Same size, same furniture, same place on the page: a viewer
 * scanning the home list should not be able to tell which component drew which card.
 */
import Link from "next/link";
import { SPORT_LABEL } from "@/lib/sports";
import type { TeamCardMatch } from "@/lib/team-matches";

export function TeamScoreCard({ match }: { match: TeamCardMatch }) {
  const live = match.status === "live" && !match.finished;
  const statusLabel = live ? "Live" : match.finished ? "Finished" : match.status === "closed" ? "Result" : "Upcoming";

  return (
    <Link
      href={match.href}
      // The sport is a spine down the edge rather than a gradient chip: still identifiable at a
      // glance, but it frames the score instead of competing with it.
      className={`sport-${match.sport} card card-spine block py-3 pl-4 pr-3 ${
        live ? "card-live" : ""
      }`}
      data-testid={`card-${match.id}`}
    >
      <div className="mb-2 flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={`sport-${match.sport} sport-dot shrink-0`} aria-hidden />
          <span className="truncate">{[SPORT_LABEL[match.sport], match.label].filter(Boolean).join(" · ")}</span>
        </span>
        <span className={`pill shrink-0 ${live ? "pill-live" : ""}`}>
          {live && <span className="live-dot" aria-hidden="true" />}
          {statusLabel}
        </span>
      </div>

      {(["A", "B"] as const).map((side) => (
        <div key={side} className="flex items-center gap-2 py-0.5">
          <span className={`h-5 w-1 shrink-0 rounded-full ${side === "A" ? "bg-side-a" : "bg-side-b"}`} />
          <span className={`min-w-0 flex-1 truncate ${match.winner === side ? "font-bold" : "font-medium"}`}>
            {match.sides[side].name}
          </span>
          <span className={`shrink-0 tabular-nums ${match.sides[side].detail === "Yet to bat" ? "text-xs text-muted" : match.winner === side ? "font-bold" : "font-semibold"}`}>
            {/* A sport whose score is not a number gives its own line — cricket's "164/6 (18.2)" —
                because the runs alone would not say how many overs they took. */}
            {/* Nothing before the start: 0 and 0 is a score, and there is not one yet. */}
            {match.status === "scheduled" ? "" : match.sides[side].detail || match.sides[side].score}
          </span>
        </div>
      ))}

      {match.note && <p className="mt-1.5 text-xs text-muted">{match.note}</p>}
    </Link>
  );
}
