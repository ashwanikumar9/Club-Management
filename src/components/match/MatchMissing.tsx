"use client";

/**
 * What someone sees when a match link does not resolve.
 *
 * The bare "This match does not exist" is accurate and useless: the commonest way to arrive here
 * is following a shared link while the app is in prototype mode, where matches live in the browser
 * that scored them and travel nowhere. Saying so turns a dead end into an explanation.
 */
import Link from "next/link";
import { isRemote } from "@/lib/store";

export function MatchMissing({ sport }: { sport: string }) {
  const what = sport ? `This ${sport} match` : "This match";
  return (
    <div className="mx-auto max-w-md py-10 text-center" data-testid="match-missing">
      <p className="text-lg font-semibold">{what} isn&rsquo;t here</p>
      {isRemote ? (
        <p className="mt-2 text-sm text-muted">
          The link may be wrong, or the match may have been deleted by whoever created it.
        </p>
      ) : (
        <p className="mt-2 text-sm text-muted">
          This app is running in prototype mode, where matches are saved in the browser that scored
          them and are not shared between devices. If someone sent you this link, ask them for the
          score instead — or open it on the device they scored it on.
        </p>
      )}
      <div className="mt-4 flex justify-center gap-3">
        <Link href="/" className="rounded-xl border border-border px-4 py-2 text-sm font-semibold">
          Home
        </Link>
        <Link href="/search" className="btn-grad rounded-xl px-4 py-2 text-sm font-semibold text-white">
          Find a match
        </Link>
      </div>
    </div>
  );
}
