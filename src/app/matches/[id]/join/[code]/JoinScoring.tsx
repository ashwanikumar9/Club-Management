"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { use, useState } from "react";
import { hasScoringAccess, joinAsScorer } from "@/lib/rally/mutations";
import type { Match } from "@/lib/rally/types";
import { updateMatch, useMatch, useUser } from "@/lib/store";

/**
 * Joining a match as a scorer through one link (requirement A5).
 *
 * At a six-court event with volunteer scorers, the slow part was never the scoring: it was adding
 * each person by mobile number and then telling them which match was theirs. This page does both
 * from a link the organiser can paste into WhatsApp.
 *
 * Joining grants access, not control. The person still presses "take over" on the scorer screen, so
 * someone opening the link mid-game cannot silently seize a live match.
 */
export function JoinScoring({ params }: { params: Promise<{ id: string; code: string }> }) {
  const { id, code } = use(params);
  const match = useMatch(id);
  if (match === undefined) return <p className="py-10 text-center text-muted">Loading…</p>;
  if (match === null) return <p className="py-10 text-center text-muted">This match does not exist.</p>;
  return <Join match={match} code={code} />;
}

function Join({ match, code }: { match: Match; code: string }) {
  const router = useRouter();
  const user = useUser();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const title = `${match.sides.A.name} v ${match.sides.B.name}`;

  if (!user) {
    return (
      <div className="space-y-4 py-6 text-center">
        <h1 className="text-lg font-bold">Score {title}</h1>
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
        <h1 className="text-lg font-bold">{title}</h1>
        <p className="rounded-2xl border-2 border-accent bg-accent/10 p-4 text-center font-semibold">
          You already have scoring access.
        </p>
        <Link href={`/matches/${match.id}/score`} className="btn-grad block rounded-xl py-3 text-center font-semibold text-white">
          Go to the scorer screen
        </Link>
      </div>
    );
  }

  const join = () => {
    setBusy(true);
    const message = updateMatch(match.id, (m) => joinAsScorer(m, code, user));
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    router.push(`/matches/${match.id}/score`);
  };

  return (
    <div className="space-y-4 py-6">
      <div>
        <h1 className="text-lg font-bold">{title}</h1>
        <p className="mt-0.5 text-sm text-muted">
          {match.sport.replace("_", " ")} · {match.format}
          {match.venue ? ` · ${match.venue}` : ""}
        </p>
      </div>
      <p className="text-sm text-muted">
        Joining adds you to this match&rsquo;s scorers. Whoever is scoring now keeps control until you take
        over, so nothing is interrupted.
      </p>
      {error && <p className="rounded-xl border border-red-300 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      <button
        type="button"
        onClick={join}
        disabled={busy}
        data-testid="join-scoring"
        className="btn-grad block w-full rounded-xl py-3 text-center font-semibold text-white disabled:opacity-60"
      >
        {busy ? "Joining…" : "Join as a scorer"}
      </button>
    </div>
  );
}
