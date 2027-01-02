"use client";

import { SportBadge } from "@/components/SportGlyph";
import Link from "next/link";
import { Glyph } from "@/components/Glyph";
import { useState, useSyncExternalStore } from "react";
import { ScoreCard } from "@/components/cards/ScoreCard";
import { TeamScoreCard } from "@/components/cards/TeamScoreCard";
import { demoMatches } from "@/lib/demo";
import { localPerson } from "@/lib/directory";
import { eventStatus, knownCities, nearYou, yourEvents, type EventItem, type EventStatus } from "@/lib/home";
import { myCards } from "@/lib/players/cards";
import { isFinished } from "@/lib/match/autoclose";
import { hasScoringAccess } from "@/lib/rally/mutations";
import { FORMAT_LABELS, SPORTS } from "@/lib/rally/sports";
import { SPORT_LABEL } from "@/lib/sports";
import { AthleticsCard } from "@/components/cards/AthleticsCard";
import { useNow } from "@/components/useNow";
import { allTeamCards } from "@/lib/team-matches";
import type { Match } from "@/lib/rally/types";
import { readCity, readRecent, saveCity } from "@/lib/recent";
import { tieState } from "@/lib/tie/tie";
import type { Tie } from "@/lib/tie/types";
import { champion, type Data } from "@/lib/tournament/engine";
import { scheduleKey } from "@/lib/tournament/schedule";
import type { Tournament } from "@/lib/tournament/types";
import {
  isRemote,
  saveMatch,
  setUser,
  useFootballMatches,
  useCricketMatches,
  useAthleticsEvents,
  useKabaddiMatches,
  useKhoKhoMatches,
  useMatches,
  useMeets,
  usePlayerContacts,
  usePlayers,
  useRegistrations,
  useTies,
  useTournamentData,
  useTournaments,
  useUser,
} from "@/lib/store";

// The chosen city and recent visits live in this browser; read them after hydration.
const cityListeners = new Set<() => void>();
const subscribeCity = (fn: () => void) => {
  cityListeners.add(fn);
  return () => void cityListeners.delete(fn);
};
function useCity(): [string, (c: string) => void] {
  const city = useSyncExternalStore(subscribeCity, readCity, () => "");
  return [
    city,
    (c: string) => {
      saveCity(c);
      cityListeners.forEach((fn) => fn());
    },
  ];
}
let recentCache: { key: string; ids: string[] } = { key: "", ids: [] };
function recentIds(): string[] {
  const list = readRecent();
  const key = list.map((r) => r.id).join(",");
  if (key !== recentCache.key) recentCache = { key, ids: list.map((r) => r.id) };
  return recentCache.ids;
}
const NO_IDS: string[] = [];
const noop = () => () => {};

const STATUS_TEXT: Record<EventStatus, string> = { live: "On now", upcoming: "Upcoming", finished: "Finished" };

function EventCard({ item, tournaments, data }: { item: EventItem; tournaments: Record<string, Tournament>; data: Data }) {
  const status = eventStatus(item, tournaments);
  if (item.kind === "meet") {
    const m = item.meet;
    const sports = [...new Set(m.events.map((e) => SPORT_LABEL[e.sport]))].join(", ");
    return (
      <Link href={`/meets/${m.id}`} className="block h-full rounded-2xl border border-border bg-surface p-4">
        <span className="mb-2 flex flex-wrap gap-1" aria-hidden>
          {[...new Set(m.events.map((e) => e.sport))].map((sp) => (
            <SportBadge key={sp} sport={sp} size="sm" />
          ))}
        </span>
        <p className="flex justify-between gap-2 text-xs text-muted">
          <span className="truncate">Sports meet · {sports}</span>
          <span className={status === "live" ? "font-semibold text-live" : ""}>{STATUS_TEXT[status]}</span>
        </p>
        <p className="mt-0.5 font-semibold">{m.name}</p>
        <p className="text-sm text-muted">
          {[m.startDate, [m.venue, m.city].filter(Boolean).join(", "), `${m.events.length} event${m.events.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
        </p>
      </Link>
    );
  }
  const t = item.t;
  const winner = champion(t, data);
  return (
    <Link href={`/tournaments/${t.id}`} className="block h-full rounded-2xl border border-border bg-surface p-4">
      <span className="mb-2 block">
        <SportBadge sport={t.sport} size="sm" />
      </span>
      <p className="flex justify-between gap-2 text-xs text-muted">
        <span className="truncate">
          {SPORT_LABEL[t.sport]} · {FORMAT_LABELS[t.format]} · {t.entries.length} entries
        </span>
        <span className={status === "live" ? "font-semibold text-live" : ""}>{STATUS_TEXT[status]}</span>
      </p>
      <p className="mt-0.5 font-semibold">{t.name}</p>
      <p className="text-sm text-muted">
        {winner ? (
          <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
            <Glyph name="trophy" className="h-4 w-4 text-[var(--gold)]" /> {t.entries.find((e) => e.id === winner)?.name}
          </span>
        ) : (
          [t.startDate, [t.venue, t.city].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || " "
        )}
      </p>
    </Link>
  );
}

function TieCard({ tie, data }: { tie: Tie; data: Data }) {
  const state = tieState(tie, data.matches);
  return (
    <li>
      <Link href={`/ties/${tie.id}`} className="block rounded-2xl border border-border bg-surface p-4">
        <p className="text-xs text-muted">
          {SPORTS[tie.sport].name} · Team tie · best of {tie.matchCount}
          {state.live && <span className="pill pill-live ml-2">
              <span className="live-dot" aria-hidden="true" /> Live
            </span>}
        </p>
        {(["A", "B"] as const).map((side) => (
          <p key={side} className={`flex justify-between ${state.winner === side ? "font-bold" : "font-medium"}`}>
            <span className="truncate">{tie.teams[side].name}</span>
            <span className="tabular">{state.score[side]}</span>
          </p>
        ))}
      </Link>
    </li>
  );
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

function CityPicker({ city, setCity, cities }: { city: string; setCity: (c: string) => void; cities: string[] }) {
  const [editing, setEditing] = useState(!city);
  const [value, setValue] = useState(city);
  if (!editing) {
    return (
      <button type="button" onClick={() => setEditing(true)} className="text-sm font-medium text-side-a">
        <span className="inline-flex items-center gap-1">
          <Glyph name="pin" /> {city} · change
        </span>
      </button>
    );
  }
  return (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        setCity(value);
        setEditing(false);
      }}
    >
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder="Your city, e.g. Patna" aria-label="Your city" list="known-cities" />
      <datalist id="known-cities">
        {cities.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <button type="submit" className="btn-grad shrink-0 rounded-lg px-4 text-sm font-semibold">
        Save
      </button>
    </form>
  );
}

export function MatchList() {
  const matches = useMatches();
  // Kabaddi, kho-kho, football and cricket each keep their own collection. A viewer does not care, so the
  // home list reads all four and sorts them together.
  const kabaddi = useKabaddiMatches();
  const khokho = useKhoKhoMatches();
  const football = useFootballMatches();
  const cricket = useCricketMatches();
  const athletics = useAthleticsEvents();
  const tournaments = useTournaments();
  const ties = useTies();
  const data = useTournamentData();
  const meets = useMeets();
  const cards = usePlayers();
  const contacts = usePlayerContacts();
  const regs = useRegistrations();
  const user = useUser();
  const [city, setCity] = useCity();
  const recent = useSyncExternalStore(noop, recentIds, () => NO_IDS);
  const now = useNow(true, 30_000);
  if (matches === null || tournaments === null || ties === null || meets === null || data === null) return <p className="py-10 text-center text-muted">Loading…</p>;

  const myCardIds = cards ? myCards(Object.values(cards), contacts, user).map((c) => c.id) : [];
  const mine = yourEvents(user, meets, tournaments, regs, myCardIds, recent);
  const near = nearYou(city, meets, tournaments).filter((i) => !mine.some((m) => m.id === i.id));
  const team = allTeamCards({ kabaddi, khokho, football, cricket }, now).filter((m) => !m.inEvent);
  // Athletics is not a two-sided match, so it is listed beside the matches rather than among them.
  const track = Object.values(athletics ?? {}).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  // Over, but not closed yet: with the results, where somebody would look for it.
  const over = { event: (e: (typeof track)[number]) => isFinished("athletics", e, now), match: (m: Match) => isFinished("matches", m, now) };
  const liveTrack = track.filter((e) => e.status === "live" && !over.event(e));
  const upcomingTrack = track.filter((e) => e.status === "scheduled");
  const resultsTrack = track.filter((e) => e.status === "closed" || over.event(e));
  const liveTeam = team.filter((m) => m.status === "live" && !m.finished);
  const upcomingTeam = team.filter((m) => m.status === "scheduled");
  const resultsTeam = team.filter((m) => m.status === "closed" || m.finished);
  const live = Object.values(matches).filter((m) => m.status === "live" && !over.match(m));
  // Matches inside ties and tournaments are reached through them; the lists below are the single matches.
  const singles = Object.values(matches).filter((m) => !m.tie && !m.tournament);
  const upcoming = singles
    .filter((m) => m.status === "scheduled")
    .sort((a, b) => scheduleKey(a.schedule).localeCompare(scheduleKey(b.schedule)) || b.createdAt.localeCompare(a.createdAt));
  const results = singles.filter((m) => m.status === "closed" || over.match(m)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const tieList = Object.values(ties)
    .filter((x) => !x.tournament)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const nothing =
    Object.keys(matches).length === 0 &&
    team.length === 0 &&
    Object.keys(tournaments).length === 0 &&
    Object.keys(meets).length === 0;

  return (
    <div className="space-y-6">
      {(live.length > 0 || liveTeam.length > 0 || liveTrack.length > 0) && (
        <Section title="Live now">
          <ul className="space-y-3" data-testid="live-now">
            {live.map((m) => (
              <li key={m.id}>
                <ScoreCard match={m} />
              </li>
            ))}
            {liveTeam.map((m) => (
              <li key={m.id}>
                <TeamScoreCard match={m} />
              </li>
            ))}
            {liveTrack.map((e) => (
              <li key={e.id}>
                <AthleticsCard event={e} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/*
        Three gradient tiles used to be the loudest thing on this page, shouting over the live score
        a viewer actually came for. They are actions, not content: now one surface each with a
        tinted glyph, and the only gradient left is the brand's, on the primary action.
      */}
      <div className="grid grid-cols-3 gap-2">
        {(
          [
            ["/matches/new", "match", "Match", "Score a game", true],
            ["/tournaments/new", "trophy", "Tournament", "Run a bracket", false],
            ["/meets/new", "medal", "Sports meet", "A whole day", false],
          ] as const
        ).map(([href, glyph, label, hint, primary]) => (
          <Link key={href} href={href} className="tile" data-testid={`new-${glyph}`}>
            <span
              className={`tile-glyph ${primary ? "tile-glyph-primary" : ""}`}
              style={primary ? undefined : { ["--tile-tint" as string]: "var(--side-a)" }}
              aria-hidden
            >
              <Glyph name={glyph} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{label}</span>
              <span className="block truncate text-[11px] text-muted">{hint}</span>
            </span>
          </Link>
        ))}
      </div>

      {mine.length > 0 && (
        <Section title={`Your events (${mine.length})`}>
          <ul className="rail">
            {mine.map((i) => (
              <li key={i.id}>
                <EventCard item={i} tournaments={tournaments} data={data} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Link
        href="/search"
        className="card flex items-center justify-between px-4 py-3 text-sm"
        data-testid="find-link"
      >
        <span className="min-w-0">
          <span className="block font-semibold">Find a match, player or team</span>
          <span className="block text-xs text-muted">Browse by sport, or search by name</span>
        </span>
        <span className="tile-glyph shrink-0" style={{ ["--tile-tint" as string]: "var(--muted)" }} aria-hidden>
          <Glyph name="search" />
        </span>
      </Link>

      <Section title="Near you" action={city ? <CityPicker city={city} setCity={setCity} cities={knownCities(meets, tournaments)} /> : undefined}>
        {!city ? (
          <div className="space-y-2 rounded-2xl border border-dashed border-border p-4">
            <p className="text-sm text-muted">Set your city to see tournaments and sports meets happening near you.</p>
            <CityPicker city={city} setCity={setCity} cities={knownCities(meets, tournaments)} />
          </div>
        ) : near.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border p-4 text-center text-sm text-muted">No upcoming events in {city} yet.</p>
        ) : (
          <ul className="rail">
            {near.map((i) => (
              <li key={i.id}>
                <EventCard item={i} tournaments={tournaments} data={data} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      {tieList.length > 0 && (
        <Section title="Team ties">
          <ul className="space-y-3">
            {tieList.map((x) => (
              <TieCard key={x.id} tie={x} data={data} />
            ))}
          </ul>
        </Section>
      )}

      {(upcoming.length > 0 || upcomingTeam.length > 0 || upcomingTrack.length > 0) && (
        <Section title="Upcoming matches">
          <ul className="space-y-4" data-testid="upcoming">
            {upcoming.map((m) => (
              <UpcomingMatch key={m.id} match={m} canScore={hasScoringAccess(m, user)} />
            ))}
            {upcomingTrack.map((e) => (
              <li key={e.id}>
                <AthleticsCard event={e} />
              </li>
            ))}
            {upcomingTeam.map((m) => (
              <li key={m.id}>
                <TeamScoreCard match={m} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {(results.length > 0 || resultsTeam.length > 0 || resultsTrack.length > 0) && (
        <Section title="Results">
          <ul className="space-y-3" data-testid="results">
            {results.slice(0, 20).map((m) => (
              <li key={m.id}>
                <ScoreCard match={m} />
              </li>
            ))}
            {resultsTrack.slice(0, 20).map((e) => (
              <li key={e.id}>
                <AthleticsCard event={e} />
              </li>
            ))}
            {resultsTeam.slice(0, 20).map((m) => (
              <li key={m.id}>
                <TeamScoreCard match={m} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {nothing && (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <p className="font-medium">No matches yet</p>
          <p className="mt-1 text-sm text-muted">
            Create a match, tournament or sports meet with the buttons above, or load samples to explore
            {user || isRemote ? "" : " (you'll be signed in as @organiser)"}.
          </p>
          {isRemote && !user ? (
            <p className="mt-3 text-sm font-medium">Sign in (top right) to create matches or load the samples.</p>
          ) : (
            <button
              type="button"
              onClick={() => {
                const organiser = user ?? setUser("@organiser")!;
                demoMatches(organiser, ["@court1", "+919876543210"].map((key) => localPerson(key, false).id)).forEach(saveMatch);
              }}
              className="mt-4 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium"
            >
              Load sample matches
            </button>
          )}
        </div>
      )}

      {!isRemote && (
        <p className="text-xs text-muted">
          Prototype: matches are saved in this browser only. Open a match in two tabs to see live updates between the scorer and public view.
        </p>
      )}
    </div>
  );
}

function UpcomingMatch({ match, canScore }: { match: Match; canScore: boolean }) {
  return (
    <li className="space-y-2">
      <ScoreCard match={match} />
      {canScore && (
        <Link href={`/matches/${match.id}/score`} className="block rounded-lg border border-border bg-surface py-2 text-center text-sm font-medium">
          Open scorer to start
        </Link>
      )}
    </li>
  );
}
