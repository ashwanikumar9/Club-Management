"use client";

import { SportGlyph } from "@/components/SportGlyph";
import { Place } from "@/components/Bits";
import Link from "next/link";
import { ageOf, initials, profileSummary, type PlayerCard } from "@/lib/players/cards";
import type { PlayerStats } from "@/lib/players/stats";

import { SPORT_LABEL } from "@/lib/sports";
import { useBirthYears } from "@/lib/store";

/** A player's card: who they are, their sports and their record. Used on profiles and in the directory. */
export function PlayerCardView({
  card,
  stats,
  href,
  mine = false,
  overall,
}: {
  card: PlayerCard;
  stats: PlayerStats;
  href?: string;
  mine?: boolean;
  /**
   * The full record across every sport, from the projected rows. `stats` covers the rally family
   * only, so without this the header would say "0 played" while the table underneath it counts a
   * kabaddi match — two numbers on one card disagreeing, which is worse than either being absent.
   */
  overall?: { played: number; won: number; form: ("W" | "L" | "D")[] };
}) {
  const titles = stats.medals.filter((m) => m.place === 1).length;
  // Only there for the player and whoever made the card.
  const age = ageOf(useBirthYears()[card.id]);
  const played = overall?.played ?? stats.played;
  const won = overall?.won ?? stats.won;
  const form = overall?.form ?? stats.form;
  const rate = played ? Math.round((won / played) * 100) : null;
  const body = (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface ">
      <div className="flex items-center gap-3 p-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent/15 text-xl font-bold text-accent">{initials(card.name)}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-bold leading-tight">
            {card.name}
            {mine && <span className="ml-2 align-middle text-xs font-semibold text-accent">You</span>}
          </p>
          <p className="truncate text-sm text-muted">
            {[card.club, age !== null && `Age ${age}`].filter(Boolean).join(" · ") || "Player"}
          </p>
        </div>
        {stats.medals.length > 0 && (
          <span className="flex shrink-0 gap-1" role="img" aria-label={`${stats.medals.length} medal${stats.medals.length === 1 ? "" : "s"}`}>
            {stats.medals.slice(0, 3).map((m, i) => (
              <Place key={i} place={m.place} />
            ))}
          </span>
        )}
      </div>
      {card.sports.length > 0 && (
        <ul className="space-y-1 px-4 pb-3">
          {card.sports.map((s) => (
            <li key={s} className="flex min-w-0 items-center gap-2 text-xs">
              <span className={`sport-${s} sport-soft inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-semibold`}>
                <SportGlyph sport={s} className="h-3.5 w-3.5" /> {SPORT_LABEL[s]}
              </span>
              <span className="truncate text-muted">{profileSummary(card, s)}</span>
            </li>
          ))}
        </ul>
      )}
      <dl className="tabular grid grid-cols-4 divide-x divide-border border-y border-border text-center">
        {[
          ["Played", played],
          ["Won", won],
          ["Win %", rate === null ? "–" : `${rate}%`],
          ["Titles", titles],
        ].map(([label, value]) => (
          <div key={label} className="py-2.5">
            <dd className="text-xl font-bold">{value}</dd>
            <dt className="text-[10px] font-medium uppercase tracking-wide text-muted">{label}</dt>
          </div>
        ))}
      </dl>
      <div className="flex items-center gap-1.5 px-4 py-2.5 text-xs text-muted">
        <span className="mr-1">Form</span>
        {form.length === 0 && <span>No results yet</span>}
        {form.map((r, i) => (
          <span key={i} className={`grid h-5 w-5 place-items-center rounded text-[10px] font-bold text-white ${r === "W" ? "bg-accent-fill" : r === "D" ? "bg-[#5b6471]" : "bg-danger-fill"}`}>
            {r}
          </span>
        ))}
        {stats.live.length > 0 && <span className="pill pill-live ml-auto">
            <span className="live-dot" aria-hidden="true" /> Playing now
          </span>}
      </div>
    </div>
  );
  return href ? (
    <Link href={href} className="block">
      {body}
    </Link>
  ) : (
    body
  );
}
