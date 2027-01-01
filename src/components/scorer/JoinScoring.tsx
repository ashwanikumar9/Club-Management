"use client";

import Link from "next/link";
import type { Route } from "next";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { ErrorNote } from "@/components/Bits";
import { SportHeading } from "@/components/SportGlyph";
import { hasScoringAccess, type Scorable } from "@/lib/match/access";
import {
  joinScoring,
  useAthleticsEvent,
  useCricketMatch,
  useFootballMatch,
  useKabaddiMatch,
  useKhoKhoMatch,
  useMatch,
  useUser,
  type ScoredCollection,
} from "@/lib/store";

type Joinable = Scorable & { venue?: string; name?: string; sides?: { A: { name: string }; B: { name: string } } };

const READ: Record<ScoredCollection, (id: string) => Joinable | null | undefined> = {
  matches: useMatch,
  kabaddi: useKabaddiMatch,
  khokho: useKhoKhoMatch,
  football: useFootballMatch,
  cricket: useCricketMatch,
  athletics: useAthleticsEvent,
};

/**
 * Joining as a scorer through one link (requirement A5), for any sport.
 *
 * At a six-court event with volunteer scorers, the slow part was never the scoring: it was adding each
 * person by mobile number and then telling them which match was theirs. This page does both from a link the
 * organiser can paste into WhatsApp.
 *
 * Joining grants access, not control. The person still presses "take over" on the scorer screen, so someone
 * opening the link mid-game cannot silently seize a live match.
 */
export function JoinScoring({ params, collection }: { params: Promise<{ id: string; code: string }>; collection: ScoredCollection }) {
  const { id, code } = use(params);
  // `collection` is fixed by the page, so the same hook runs on every render.
  const useItem = READ[collection];
  const match = useItem(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <p className="py-10 text-center text-muted">This match does not exist.</p>;
  return <Join match={match} code={code} collection={collection} />;
}

function Join({ match, code, collection }: { match: Joinable; code: string; collection: ScoredCollection }) {
  const router = useRouter();
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const title = match.sides ? `${match.sides.A.name} v ${match.sides.B.name}` : (match.name ?? "This event");
  const scoring = `/${collection}/${match.id}/score` as Route;
  const heading = (
    <div>
      <SportHeading sport={match.sport}>{title}</SportHeading>
      {match.venue && <p className="mt-0.5 text-sm text-muted">{match.venue}</p>}
    </div>
  );

  if (!user) {
    return (
      <div className="space-y-4 py-6">
        {heading}
        <p className="text-sm text-muted">
          Sign in from the top right with your mobile number, then open this link again. It takes a few
          seconds and only has to be done once on this phone.
        </p>
      </div>
    );
  }

  if (hasScoringAccess(match, user)) {
    return (
      <div className="space-y-4 py-6">
        {heading}
        <p className="rounded-2xl border border-accent/40 bg-accent/10 p-4 text-center font-semibold">You already have scoring access.</p>
        <Link href={scoring} className="btn-grad block rounded-xl py-3 text-center font-semibold text-white">
          Go to the scorer screen
        </Link>
      </div>
    );
  }

  const join = async () => {
    setBusy(true);
    const message = await joinScoring(collection, match.id, code, user);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    router.push(scoring);
  };

  return (
    <div className="space-y-4 py-6">
      {heading}
      <p className="text-sm text-muted">
        Joining adds you to the people who can score this. Whoever is scoring now keeps control until you take
        over, so nothing is interrupted.
      </p>
      {error && <ErrorNote>{error}</ErrorNote>}
      <button
        type="button"
        onClick={() => void join()}
        disabled={busy}
        data-testid="join-scoring"
        className="btn-grad block w-full rounded-xl py-3 text-center font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Joining…" : "Join as a scorer"}
      </button>
    </div>
  );
}
